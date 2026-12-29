from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Project, RosterMember, RosterTeam, Task, Team, TeamMember, User
from ..notifications import add_notification
from ..permissions import active_employees, can_view_project, is_tagged, require_scrum_master
from ..schemas import (
    AdminProjectTeamIn,
    DecisionIn,
    InviteEmployeesIn,
    RosterTeamIn,
    TeamBatchIn,
    TeamIn,
    TeamReviewIn,
)
from ..security import current_user, require_roles
from ..serializers import project_json
from .project_requests import active_admin_ids, sync_request_status

router = APIRouter()


def roster_json(db: Session, team: RosterTeam, *, include_pending: bool):
    """Serialize a reusable Scrum-master roster with its member statuses."""
    owner = db.get(User, team.owner_id)
    memberships = select(RosterMember, User).join(User, User.id == RosterMember.user_id).where(
        RosterMember.team_id == team.id
    )
    if not include_pending:
        memberships = memberships.where(
            RosterMember.status == "accepted", User.active.is_(True), User.role == "employee"
        )
    rows = db.execute(memberships.order_by(User.name, User.id)).all()
    return {
        "id": team.id,
        "name": team.name,
        "owner_id": team.owner_id,
        "owner_name": owner.name,
        "members": [
            {"id": member.id, "user_id": user.id, "name": user.name, "status": member.status}
            for member, user in rows
        ],
    }


def roster_project_members(db: Session, team_ids: list[int]):
    """Expand selected reusable rosters into their active employee IDs."""
    members = set()
    for team_id in set(team_ids):
        team = db.get(RosterTeam, team_id)
        if not team or not is_tagged(db.get(User, team.owner_id), "scrum_master"):
            raise HTTPException(400, "Choose available workspace teams")
        members.add(team.owner_id)
        members.update(db.scalars(
            select(RosterMember.user_id)
            .join(User, User.id == RosterMember.user_id)
            .where(
                RosterMember.team_id == team.id,
                RosterMember.status == "accepted",
                User.active.is_(True),
                User.role == "employee",
            )
        ))
    return members


def project_team_json(db: Session, team: Team):
    """Serialize a project team and each member's invitation status."""
    members = db.execute(
        select(TeamMember, User)
        .join(User, User.id == TeamMember.user_id)
        .where(TeamMember.team_id == team.id)
        .order_by(User.name, User.id)
    )
    return {
        "id": team.id,
        "name": team.name,
        "discipline": team.discipline,
        "scrum_master_id": team.scrum_master_id,
        "review_status": team.review_status,
        "members": [
            {
                "user_id": member.user_id,
                "name": user.name,
                "status": member.invitation_status,
                "is_scrum_master": member.is_scrum_master,
            }
            for member, user in members
        ],
    }


def clear_member_tasks(db: Session, team_id: int, user_id: int):
    """Return unfinished work to the queue when an employee leaves a team."""
    tasks = db.scalars(
        select(Task).where(
            Task.team_id == team_id,
            Task.assignee_id == user_id,
            Task.status != "done",
        )
    ).all()
    for task in tasks:
        task.assignee_id = None
        task.status = "waiting"
        task.completed_at = None


@router.get("/roster-teams")
def list_roster_teams(
    mine: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """List visible reusable team rosters, optionally including the owner's pending invites."""
    query = select(RosterTeam).join(User, User.id == RosterTeam.owner_id)
    if mine:
        require_scrum_master(user)
        query = query.where(RosterTeam.owner_id == user.id)
    elif user.role != "admin" and not (is_tagged(user, "product_owner") or is_tagged(user, "scrum_master")):
        raise HTTPException(403, "Only project owners, scrum masters and admins can browse teams")
    teams = db.scalars(query.order_by(RosterTeam.name, RosterTeam.id)).all()
    return [
        roster_json(db, team, include_pending=mine)
        for team in teams
        if mine or is_tagged(db.get(User, team.owner_id), "scrum_master")
    ]


@router.post("/roster-teams", status_code=201)
def create_roster_team(
    data: RosterTeamIn,
    db: Session = Depends(get_db),
    owner: User = Depends(require_scrum_master),
):
    """Create a uniquely named reusable roster for the signed-in Scrum master."""
    name = data.name.strip()
    if len(name) < 2:
        raise HTTPException(422, "Enter at least two characters for the team name")
    duplicate = select(RosterTeam.id).where(
        RosterTeam.owner_id == owner.id, func.lower(RosterTeam.name) == name.lower()
    )
    if db.scalar(duplicate):
        raise HTTPException(409, "You already have a team with that name")
    team = RosterTeam(name=name, owner_id=owner.id)
    db.add(team)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "You already have a team with that name")
    return roster_json(db, team, include_pending=True)


@router.post("/roster-teams/{team_id}/invitations", status_code=201)
def invite_roster_members(
    team_id: int,
    data: InviteEmployeesIn,
    db: Session = Depends(get_db),
    owner: User = Depends(require_scrum_master),
):
    """Invite active employees to a reusable roster and notify each invitee."""
    team = db.scalar(
        select(RosterTeam)
        .where(RosterTeam.id == team_id, RosterTeam.owner_id == owner.id)
        .with_for_update()
    )
    if not team:
        raise HTTPException(404, "Team not found")
    ids = set(data.user_ids) - {owner.id}
    if not ids:
        raise HTTPException(400, "Choose another employee")
    active_employees(db, ids)
    existing = {
        item.user_id: item
        for item in db.scalars(select(RosterMember).where(RosterMember.team_id == team.id).with_for_update())
    }
    invited = 0
    for user_id in sorted(ids):
        member = existing.get(user_id)
        if member and member.status != "rejected":
            continue
        if member:
            member.status = "pending"
        else:
            db.add(RosterMember(team_id=team.id, user_id=user_id))
        add_notification(db, user_id, "project", "Team invitation", f"{owner.name} invited you to join {team.name}.", "/invitations")
        invited += 1
    db.commit()
    return {"invited": invited, "team": roster_json(db, team, include_pending=True)}


@router.get("/roster-invitations")
def roster_invitations(db: Session = Depends(get_db), user: User = Depends(require_roles("employee"))):
    """List pending reusable-team invitations for the signed-in employee."""
    rows = db.execute(
        select(RosterMember, RosterTeam, User)
        .join(RosterTeam, RosterTeam.id == RosterMember.team_id)
        .join(User, User.id == RosterTeam.owner_id)
        .where(RosterMember.user_id == user.id, RosterMember.status == "pending")
    ).all()
    return [
        {"id": member.id, "team": team.name, "owner": owner.name}
        for member, team, owner in rows
        if is_tagged(owner, "scrum_master")
    ]


@router.post("/roster-invitations/{invitation_id}/respond")
def respond_roster_invitation(
    invitation_id: int,
    data: DecisionIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee")),
):
    """Accept or decline a reusable-roster invitation belonging to the caller."""
    member = db.scalar(
        select(RosterMember)
        .where(RosterMember.id == invitation_id, RosterMember.user_id == user.id)
        .with_for_update()
    )
    if not member:
        raise HTTPException(404, "Team invitation not found")
    team = db.get(RosterTeam, member.team_id)
    if not is_tagged(db.get(User, team.owner_id), "scrum_master"):
        raise HTTPException(409, "This team is unavailable")
    if member.status == "pending":
        member.status = "accepted" if data.accept else "rejected"
        add_notification(
            db,
            team.owner_id,
            "project",
            "Team invitation response",
            f"{user.name} {member.status} the invitation to {team.name}.",
            "/roster-teams",
        )
        db.commit()
    return {"id": member.id, "status": member.status}


@router.post("/projects/{project_id}/teams/batch", status_code=201)
def add_project_teams(
    project_id: int,
    data: TeamBatchIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Create a project's team proposal from selected employees and rosters."""
    project = db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role != "admin" and (project.owner_id != user.id or not is_tagged(user, "product_owner")):
        raise HTTPException(403, "Only the tagged project owner can propose teams")
    if project.setup_status != "draft":
        raise HTTPException(409, "Teams have already been submitted for this project")
    names = [item.name.strip().casefold() for item in data.teams]
    if any(not name or len(name) > 120 for name in names) or len(names) != len(set(names)):
        raise HTTPException(400, "Team names must be unique and between 1 and 120 characters")
    created = []
    for item in data.teams:
        lead = db.get(User, item.scrum_master_id)
        if not is_tagged(lead, "scrum_master"):
            raise HTTPException(400, "Each team needs an active employee tagged as its scrum master")
        members = set(item.member_ids) | roster_project_members(db, item.roster_team_ids) | {lead.id}
        if len(members) > 100:
            raise HTTPException(400, "A project team can have at most 100 members")
        active_employees(db, members)
        team = Team(
            project_id=project.id,
            name=item.name.strip(),
            discipline=item.discipline.strip()[:80],
            scrum_master_id=lead.id,
            review_status="pending",
        )
        db.add(team)
        db.flush()
        for member_id in sorted(members):
            db.add(
                TeamMember(
                    team_id=team.id,
                    user_id=member_id,
                    invitation_status="pending",
                    is_scrum_master=member_id == lead.id,
                )
            )
        created.append(team)
    project.setup_status = "pending_team_review"
    for team in created:
        add_notification(
            db,
            team.scrum_master_id,
            "project",
            "Team proposal needs your review",
            f"{team.name} · {project.name}",
            "/team-review",
        )
    db.commit()
    return [project_team_json(db, team) for team in created]


@router.post("/projects/{project_id}/teams", status_code=201)
def add_team(
    project_id: int,
    data: TeamIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Create a single project team using the same validation as batch proposals."""
    return add_project_teams(project_id, TeamBatchIn(teams=[data]), db, user)[0]


@router.patch("/admin/projects/{project_id}/teams/{team_id}")
def admin_edit_project_team(
    project_id: int,
    team_id: int,
    data: AdminProjectTeamIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Edit team membership or its Scrum master during admin review."""
    project = db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    team = db.get(Team, team_id)
    if not project or not team or team.project_id != project.id:
        raise HTTPException(404, "Project team not found")
    if project.setup_status != "pending_admin_review":
        raise HTTPException(409, "Only pending proposals can be edited here")
    if not is_tagged(db.get(User, data.scrum_master_id), "scrum_master"):
        raise HTTPException(400, "Select an active employee tagged as scrum master")
    ids = set(data.member_ids) | {data.scrum_master_id}
    if len(ids) > 100:
        raise HTTPException(400, "A project team can have at most 100 members")
    active_employees(db, ids)
    team.scrum_master_id = data.scrum_master_id
    team.review_status = "pending_admin_review"
    existing = db.scalars(select(TeamMember).where(TeamMember.team_id == team.id).with_for_update()).all()
    for member in existing:
        if member.user_id not in ids:
            clear_member_tasks(db, team.id, member.user_id)
            db.delete(member)
        else:
            member.is_scrum_master = member.user_id == team.scrum_master_id
    for member_id in ids - {member.user_id for member in existing}:
        db.add(
            TeamMember(
                team_id=team.id,
                user_id=member_id,
                invitation_status="pending",
                is_scrum_master=member_id == team.scrum_master_id,
            )
        )
    db.commit()
    return project_team_json(db, team)


@router.get("/scrum-master/project-teams")
def scrum_master_project_teams(
    db: Session = Depends(get_db),
    user: User = Depends(require_scrum_master),
):
    """List approved open project teams led by the signed-in Scrum master."""
    rows = db.execute(
        select(Team, Project)
        .join(Project)
        .where(
            Team.scrum_master_id == user.id,
            Project.setup_status == "approved",
            Project.completed_at.is_(None),
            Project.cancellation_status != "approved",
        )
        .order_by(Project.name, Team.name)
    )
    return [
        {**project_team_json(db, team), "project_id": project.id, "project_name": project.name}
        for team, project in rows
    ]


@router.post("/teams/{team_id}/invitations", status_code=201)
def invite_project_members(
    team_id: int,
    data: InviteEmployeesIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Invite active employees to an approved project team for an authorized manager."""
    team = db.scalar(
        select(Team)
        .where(Team.id == team_id)
        .with_for_update()
    )
    if not team:
        raise HTTPException(404, "Project team not found")
    project = db.get(Project, team.project_id)
    can_manage = (
        user.role == "admin"
        or (project.owner_id == user.id and is_tagged(user, "product_owner"))
        or (team.scrum_master_id == user.id and is_tagged(user, "scrum_master"))
    )
    if not can_manage:
        raise HTTPException(403, "Only an administrator, project owner, or this team's scrum master can invite members")
    if project.setup_status != "approved" or project.completed_at or project.cancellation_status == "approved":
        raise HTTPException(409, "Project invitations require an approved, open project")
    ids = set(data.user_ids) - {user.id}
    if not ids:
        raise HTTPException(400, "Choose another employee")
    active_employees(db, ids)
    existing = {
        member.user_id: member
        for member in db.scalars(select(TeamMember).where(TeamMember.team_id == team.id).with_for_update())
    }
    invited = 0
    for user_id in sorted(ids):
        member = existing.get(user_id)
        if member and member.invitation_status != "rejected":
            continue
        if member:
            member.invitation_status = "pending"
        else:
            db.add(TeamMember(team_id=team.id, user_id=user_id, invitation_status="pending"))
        add_notification(
            db,
            user_id,
            "project",
            "Project invitation",
            f"{user.name} invited you to {team.name} on {project.name}.",
            "/invitations",
        )
        invited += 1
    db.commit()
    return {
        "invited": invited,
        "team": {**project_team_json(db, team), "project_id": project.id, "project_name": project.name},
    }


@router.delete("/teams/{team_id}/members/{user_id}")
def remove_project_team_member(
    team_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Remove a project-team member and return their open tasks to the queue."""
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Project team not found")
    project = db.get(Project, team.project_id)
    can_manage = (
        user.role == "admin"
        or (project.owner_id == user.id and is_tagged(user, "product_owner"))
        or (team.scrum_master_id == user.id and is_tagged(user, "scrum_master"))
    )
    if not can_manage:
        raise HTTPException(403, "Only an administrator, project owner, or this team's scrum master can remove members")
    member = db.scalar(select(TeamMember).where(TeamMember.team_id == team_id, TeamMember.user_id == user_id))
    if not member:
        raise HTTPException(404, "Team member not found")
    if member.is_scrum_master:
        raise HTTPException(400, "The scrum master cannot be removed from their own team")
    target = db.get(User, user_id)
    for task in db.scalars(select(Task).where(Task.team_id == team_id, Task.assignee_id == user_id, Task.status != "done")):
        task.assignee_id = None
        task.status = "waiting"
        task.completed_at = None
    db.delete(member)
    if target:
        add_notification(db, target.id, "project", "Removed from project team", f"You were removed from the {team.name} team.", f"/projects/{team.project_id}")
    db.commit()
    return {"removed": user_id, "team_id": team_id}


@router.post("/teams/{team_id}/review")
def review_team(
    team_id: int,
    data: TeamReviewIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee")),
):
    """Approve a team proposal or suggest membership changes for owner review."""
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team not found")
    if team.scrum_master_id != user.id or "scrum_master" not in (user.tags or "").split(","):
        raise HTTPException(403, "Only this team's tagged scrum master can review it")
    project = db.get(Project, team.project_id)
    if project.setup_status != "pending_team_review":
        raise HTTPException(409, "This proposal is no longer in scrum master review")
    if data.accept:
        team.review_status = "approved"
    else:
        if not data.member_ids:
            raise HTTPException(400, "Include at least one proposed team member")
        ids = set(data.member_ids + [team.scrum_master_id])
        for member_id in ids:
            member = db.get(User, member_id)
            if not member or member.role != "employee" or not member.active:
                raise HTTPException(400, "Team members must be active employee accounts")
        existing = db.scalars(select(TeamMember).where(TeamMember.team_id == team.id)).all()
        by_user = {member.user_id: member for member in existing}
        for member in existing:
            if member.user_id not in ids and not member.is_scrum_master:
                clear_member_tasks(db, team.id, member.user_id)
                db.delete(member)
        for member_id in ids:
            if member_id not in by_user:
                db.add(
                    TeamMember(
                        team_id=team.id,
                        user_id=member_id,
                        invitation_status="pending",
                        is_scrum_master=member_id == team.scrum_master_id,
                    )
                )
        team.review_status = "owner_review"
        add_notification(
            db,
            project.owner_id,
            "project",
            "Team member changes need your approval",
            f"{team.name} · {project.name}",
            f"/projects/{project.id}/teams",
        )
    teams = db.scalars(select(Team).where(Team.project_id == project.id)).all()
    if teams and all(item.review_status == "approved" for item in teams):
        project.setup_status = "pending_admin_review"
        for admin_id in active_admin_ids(db):
            add_notification(
                db,
                admin_id,
                "project",
                "Project team proposal ready for review",
                project.name,
                "/admin/projects/pending",
            )
    db.commit()
    return {"team_id": team.id, "review_status": team.review_status, "project_status": project.setup_status}


@router.post("/teams/{team_id}/review/owner")
def approve_team_edits(
    team_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee")),
):
    """Approve team-member changes submitted to the tagged project owner."""
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team not found")
    project = db.get(Project, team.project_id)
    if project.owner_id != user.id or "product_owner" not in (user.tags or "").split(","):
        raise HTTPException(403, "Only the tagged project owner can approve team edits")
    if team.review_status != "owner_review":
        raise HTTPException(409, "This team has no changes waiting for owner review")
    team.review_status = "approved"
    teams = db.scalars(select(Team).where(Team.project_id == project.id)).all()
    if teams and all(item.review_status == "approved" for item in teams):
        project.setup_status = "pending_admin_review"
        for admin_id in active_admin_ids(db):
            add_notification(
                db,
                admin_id,
                "project",
                "Project team proposal ready for review",
                project.name,
                "/admin/projects/pending",
            )
    db.commit()
    return {"team_id": team.id, "review_status": team.review_status, "project_status": project.setup_status}


@router.get("/projects/{project_id}/teams")
def list_teams(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List project teams after confirming workspace visibility."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    teams = db.scalars(select(Team).where(Team.project_id == project_id)).all()
    return [project_team_json(db, team) for team in teams]


@router.post("/admin/projects/{project_id}/approve")
def approve_setup(project_id: int, db: Session = Depends(get_db), admin: User = Depends(require_roles("admin"))):
    """Approve a complete team proposal and issue its employee invitations."""
    project = db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    if not project:
        raise HTTPException(404, "Project not found")
    if project.setup_status == "approved":
        return project_json(project, db)
    if project.setup_status != "pending_admin_review":
        raise HTTPException(409, "Submit a team proposal before approval")
    teams = db.scalars(select(Team).where(Team.project_id == project_id)).all()
    if not teams:
        raise HTTPException(400, "Add at least one team before approval")
    for team in teams:
        if not is_tagged(db.get(User, team.scrum_master_id), "scrum_master"):
            raise HTTPException(409, f"Choose an active scrum master for {team.name}")
        team.review_status = "approved"
    memberships = db.scalars(
        select(TeamMember)
        .join(Team)
        .where(Team.project_id == project_id, TeamMember.invitation_status == "pending")
    ).all()
    active_employees(db, {member.user_id for member in memberships})
    project.setup_status = "approved"
    sync_request_status(db, project.id, "approved")
    for user_id in {project.owner_id, project.client_id}:
        add_notification(db, user_id, "project", "Project team proposal approved", project.name, f"/projects/{project.id}")
    for user_id in {member.user_id for member in memberships}:
        add_notification(
            db,
            user_id,
            "project",
            "Project invitation",
            f"The team proposal for {project.name} was approved. Review your invitation.",
            "/invitations",
        )
    db.commit()
    return project_json(project, db)


@router.get("/admin/projects/pending")
def pending_project_setups(db: Session = Depends(get_db), admin: User = Depends(require_roles("admin"))):
    """List project team proposals waiting for administrator review."""
    rows = db.scalars(select(Project).where(Project.setup_status == "pending_admin_review")).all()
    return [project_json(project, db) for project in rows]


@router.get("/invitations")
def invitations(db: Session = Depends(get_db), user: User = Depends(require_roles("employee"))):
    """List pending project-team invitations for an employee."""
    rows = db.execute(
        select(TeamMember, Team, Project)
        .join(Team, Team.id == TeamMember.team_id)
        .join(Project, Project.id == Team.project_id)
        .where(
            TeamMember.user_id == user.id,
            TeamMember.invitation_status == "pending",
            Project.setup_status == "approved",
        )
    ).all()
    return [
        {
            "id": member.id,
            "team_id": team.id,
            "team": team.name,
            "project_id": project.id,
            "project": project.name,
            "is_scrum_master": member.is_scrum_master,
        }
        for member, team, project in rows
    ]


@router.post("/invitations/{membership_id}/respond")
def respond_invitation(
    membership_id: int,
    data: DecisionIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee")),
):
    """Accept or decline a project-team invitation assigned to the caller."""
    membership = db.scalar(
        select(TeamMember)
        .where(TeamMember.id == membership_id, TeamMember.user_id == user.id)
        .with_for_update()
    )
    if not membership:
        raise HTTPException(404, "Invitation not found")
    team = db.get(Team, membership.team_id)
    project = db.get(Project, team.project_id)
    if project.setup_status != "approved":
        raise HTTPException(409, "The project has not been approved")
    if membership.invitation_status == "pending":
        membership.invitation_status = "accepted" if data.accept else "rejected"
        for user_id in {project.owner_id, team.scrum_master_id} - {user.id}:
            add_notification(
                db,
                user_id,
                "project",
                "Project invitation response",
                f"{user.name} {membership.invitation_status} the invitation to {team.name}.",
                f"/projects/{project.id}",
            )
        db.commit()
    return {"id": membership.id, "status": membership.invitation_status}
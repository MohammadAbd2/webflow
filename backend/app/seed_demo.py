"""Create the complete local demo workspace for manual testing.

Run with --reset-project-data only against an isolated development database.
This command intentionally removes existing project workflow data and never runs in production.
"""
import argparse
import json
import os
import textwrap
from datetime import date, datetime, timedelta
from pathlib import Path

from sqlalchemy import delete, select

from .config import is_production, upload_directory
from .db import Base, SessionLocal, engine
from .models import (
    CancellationRequest,
    Contract,
    ContractSignature,
    Conversation,
    ConversationMember,
    EmployeeReview,
    Message,
    Notification,
    Project,
    ProjectRequest,
    ProjectRequestComment,
    ProjectStep,
    RosterMember,
    RosterTeam,
    Sprint,
    Task,
    TaskComment,
    Team,
    TeamMember,
    User,
)
from .security import hash_password, verify_password

PASSWORD = os.getenv("WEBFLOW_DEMO_PASSWORD", "WebflowDemo123!")

DEMO_USERS = [
    ("demo.admin@example.com", "Demo Admin", "admin", "", 8, ["Workspace administration"], ["Studio operations dashboard"]),
    ("demo.owner@example.com", "Avery Owner", "employee", "product_owner", 7, ["Product ownership", "Web strategy"], ["Northstar client portal", "Lumen commerce site"]),
    ("demo.scrum@example.com", "Morgan Scrum", "employee", "scrum_master", 6, ["Agile delivery", "Team facilitation"], ["Northstar client portal"]),
    ("demo.frontend@example.com", "Riley Frontend", "employee", "", 5, ["React", "Accessibility"], ["Northstar client portal"]),
    ("demo.backend@example.com", "Casey Backend", "employee", "", 5, ["Python", "APIs", "MySQL"], ["Northstar client portal"]),
    ("demo.design@example.com", "Jamie Designer", "employee", "scrum_master", 4, ["UI design", "Prototyping"], ["Northstar client portal"]),
    ("demo.client@example.com", "Taylor Client", "client", "", 1, ["Client"], ["Northstar client portal"]),
    ("demo.client2@example.com", "Jordan Client", "client", "", 1, ["Client"], ["Lumen commerce site"]),
]

PROJECT_FIXTURES = [
    {
        "name": "Northstar Client Portal",
        "client": "client",
        "summary": "A secure client portal for project updates, approvals, shared files, and delivery conversations.",
        "stage": "Development",
        "progress": 56,
        "setup_status": "approved",
        "contract_status": "approved",
        "signatures": ("client", "owner"),
        "sprints": ("completed", "active", "planned"),
        "created_days_ago": 24,
        "steps": (100, 72, 35, 0),
    },
    {
        "name": "Harbor Booking Platform",
        "client": "client",
        "summary": "A responsive booking platform with availability search, reservations, customer profiles, and confirmation messages.",
        "stage": "Design",
        "progress": 31,
        "setup_status": "pending_team_review",
        "contract_status": "signed",
        "signatures": ("client", "owner"),
        "sprints": ("planned", "planned", "planned"),
        "created_days_ago": 19,
        "steps": (100, 45, 0, 0),
        "team_review_pending": True,
    },
    {
        "name": "Meridian Analytics Dashboard",
        "client": "client",
        "summary": "An analytics workspace that combines product events, adoption trends, and exportable executive reports.",
        "stage": "Completed",
        "progress": 100,
        "setup_status": "approved",
        "contract_status": "approved",
        "signatures": ("client", "owner"),
        "sprints": ("completed", "completed", "completed"),
        "created_days_ago": 46,
        "steps": (100, 100, 100, 100),
        "completed_days_ago": 4,
    },
    {
        "name": "Solstice Learning Hub",
        "client": "client",
        "summary": "A learning hub for course discovery, accessible lessons, learner progress, and instructor-managed content.",
        "stage": "Discovery",
        "progress": 12,
        "setup_status": "pending_admin_review",
        "contract_status": "pending_admin_review",
        "signatures": (),
        "sprints": ("planned", "planned", "planned"),
        "created_days_ago": 8,
        "steps": (32, 0, 0, 0),
    },
    {
        "name": "Lumen Commerce Storefront",
        "client": "client2",
        "summary": "A commerce storefront with searchable products, a streamlined checkout, order tracking, and content management.",
        "stage": "Development",
        "progress": 68,
        "setup_status": "approved",
        "contract_status": "approved",
        "signatures": ("client2", "owner"),
        "sprints": ("completed", "active", "planned"),
        "created_days_ago": 37,
        "steps": (100, 82, 40, 0),
    },
    {
        "name": "Atlas Inventory Manager",
        "client": "client2",
        "summary": "An inventory manager for stock movements, supplier records, low-stock alerts, and operational audit history.",
        "stage": "Planning",
        "progress": 8,
        "setup_status": "draft",
        "contract_status": "approved_pending_signatures",
        "signatures": ("owner",),
        "sprints": ("planned", "planned", "planned"),
        "created_days_ago": 5,
        "steps": (20, 0, 0, 0),
    },
    {
        "name": "Cedar Health Scheduling",
        "client": "client2",
        "summary": "A patient scheduling experience for appointment search, booking, reminders, and staff calendar management.",
        "stage": "Quality & Launch",
        "progress": 91,
        "setup_status": "approved",
        "contract_status": "approved",
        "signatures": ("client2", "owner"),
        "sprints": ("completed", "active", "planned"),
        "created_days_ago": 16,
        "steps": (100, 100, 76, 35),
    },
    {
        "name": "Beacon Finance Workspace",
        "client": "client2",
        "summary": "A finance workspace for budget snapshots, approval queues, secure document exchange, and monthly summaries.",
        "stage": "Design",
        "progress": 39,
        "setup_status": "pending_admin_review",
        "contract_status": "pending_admin_review",
        "signatures": (),
        "sprints": ("planned", "planned", "planned"),
        "created_days_ago": 11,
        "steps": (100, 48, 0, 0),
        "cancellation_status": "pending_admin_review",
    },
]


def clear_project_workspace(db):
    """Clear workflow and project data while keeping account records intact."""
    contract_paths = db.scalars(select(Contract.storage_path)).all()
    for model in (
        TaskComment,
        ProjectRequestComment,
        ContractSignature,
        Task,
        Sprint,
        TeamMember,
        Contract,
        EmployeeReview,
        CancellationRequest,
        ProjectStep,
        ProjectRequest,
        Team,
        Project,
        Notification,
        Message,
        ConversationMember,
        Conversation,
        RosterMember,
        RosterTeam,
    ):
        db.execute(delete(model))
    return contract_paths


def remove_old_contract_files(paths):
    """Remove only contract files previously recorded inside the configured upload directory."""
    root = Path(upload_directory()).resolve()
    for raw_path in paths:
        path = Path(raw_path).resolve()
        if path != root and root in path.parents and path.is_file():
            try:
                path.unlink()
            except OSError as error:
                print(f"Could not remove old contract file {path}: {error}")


def create_demo_users(db):
    """Create or refresh the documented demo accounts without deleting other users."""
    users = {}
    for email, name, role, tags, level, services, portfolio in DEMO_USERS:
        legacy_email = email.replace("@example.com", "@webflow.local")
        user = db.scalar(select(User).where(User.email.in_([email, legacy_email])))
        if not user:
            user = User(name=name, email=email, password_hash=hash_password(PASSWORD), role=role)
            db.add(user)
        else:
            user.password_hash = hash_password(PASSWORD)
            user.email = email
        user.name = name
        user.role = role
        user.tags = tags
        user.level = level
        user.services_json = json.dumps(services)
        case_studies = []
        for title in portfolio:
            lower_title = title.lower()
            if "portal" in lower_title:
                images = ["/portfolio/client-portal.svg", "/portfolio/design-system.svg"]
            elif "commerce" in lower_title or "lumen" in lower_title:
                images = ["/portfolio/commerce-dashboard.svg", "/portfolio/client-portal.svg"]
            else:
                images = ["/portfolio/design-system.svg", "/portfolio/commerce-dashboard.svg"]
            case_studies.append({
                "title": title,
                "service": services[0] if services else "Delivery",
                "description": f"Contributed to {title} with a focus on {services[0].lower() if services else 'product delivery'}. This case study shows the project outcome and how the work fits into the wider product experience.",
                "image_urls": images,
                "external_urls": [],
            })
        user.portfolio_json = json.dumps(case_studies)
        user.active = True
        if role == "client":
            user.organization_name = "Taylor Digital" if email == "demo.client@example.com" else "Jordan Works"
        users[email.split("@")[0].removeprefix("demo.")] = user
    db.flush()
    return users


def sprint_dates(today, index, status):
    """Return chronological 14-day dates appropriate to each seeded sprint status."""
    if status == "completed":
        start = today - timedelta(days=42 - index * 14)
    elif status == "active":
        start = today - timedelta(days=3)
    else:
        start = today + timedelta(days=11 + index * 14)
    return start, start + timedelta(days=13)


def write_demo_agreement(project):
    """Write a local-only PDF agreement describing this project's demo scope."""
    directory = Path(upload_directory())
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"demo-project-{project.id}-agreement.pdf"
    raw_lines = [
        "WEBFLOW PROJECT OWNER AGREEMENT",
        "LOCAL DEMO ONLY - NOT A LEGAL AGREEMENT",
        f"Project: {project.name}",
        "Agreed project description and scope:",
        project.description,
        "Product owner commitments:",
        "Plan and coordinate the agreed scope, delivery stages, and sprint work.",
        "Provide progress updates, quality checks, and delivery-risk communication.",
        "Client commitments:",
        "Provide required content, access, decisions, and timely milestone feedback.",
        "Review delivered work and report scope changes through the project workflow.",
        "Delivery terms:",
        "Work outside this scope requires a separately reviewed written change.",
        "This generated sample exists only to exercise contract review and signing.",
    ]
    lines = []
    for raw_line in raw_lines:
        ascii_line = raw_line.encode("ascii", "ignore").decode("ascii")
        lines.extend(textwrap.wrap(ascii_line, width=82) or [""])
    operators = []
    for line in lines:
        escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        operators.append(f"({escaped}) Tj 0 -14 Td")
    stream = ("BT /F1 11 Tf 48 750 Td " + " ".join(operators) + " ET").encode("ascii")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]
    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for object_id, body in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{object_id} 0 obj\n".encode() + body + b"\nendobj\n")
    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n".encode())
    pdf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode()
    )
    path.write_bytes(pdf)
    return path


def create_local_admin():
    """Create the isolated demo administrator without replacing another account."""
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.username == "admin"))
        if existing:
            if existing.role == "admin" and existing.active and verify_password("admin", existing.password_hash):
                print("Local demo administrator already exists.")
                return
            raise SystemExit("The username admin is already assigned. Existing account preserved.")
        email = "local-demo-admin@example.com"
        if db.scalar(select(User).where(User.email == email)):
            raise SystemExit("The local demo administrator email is already assigned. Existing account preserved.")
        db.add(User(name="Local Demo Admin", username="admin", email=email,
                    password_hash=hash_password("admin"), role="admin"))
        db.commit()
        print("Created local demo administrator.")


def create_demo_project(db, fixture, users, today, project_index, created_paths):
    """Create one scoped project with a signed-state fixture, team, roadmap, sprints, and tasks."""
    owner = users["owner"]
    client = users[fixture["client"]]
    project = Project(
        name=fixture["name"],
        description=fixture["summary"],
        client_id=client.id,
        owner_id=owner.id,
        stage=fixture["stage"],
        progress=fixture["progress"],
        target_date=today + timedelta(days=45 + project_index),
        setup_status=fixture["setup_status"],
        cancellation_status=fixture.get("cancellation_status", "none"),
        created_at=datetime.combine(today - timedelta(days=fixture["created_days_ago"]), datetime.min.time()),
    )
    if fixture.get("completed_days_ago"):
        project.completed_at = datetime.combine(
            today - timedelta(days=fixture["completed_days_ago"]), datetime.min.time()
        )
    db.add(project)
    db.flush()

    step_specs = [
        ("Discovery", "Confirm objectives, user needs, acceptance criteria, and delivery risks."),
        ("Design", "Shape the experience, accessibility requirements, and interface patterns."),
        ("Development", "Implement the agreed product scope and connect required services."),
        ("Quality & Launch", "Validate the release, resolve issues, and prepare the handoff."),
    ]
    steps = []
    for position, ((name, description), progress) in enumerate(zip(step_specs, fixture["steps"], strict=True)):
        step = ProjectStep(
            project_id=project.id,
            name=name,
            description=description,
            position=position,
            progress=progress,
        )
        db.add(step)
        steps.append(step)
    db.flush()

    team_specs = [
        ("Product & Design", "design", ("owner", "design", "frontend", "scrum")),
        ("Engineering", "scrum", ("owner", "scrum", "frontend", "backend")),
        ("Quality & Launch", "design", ("owner", "scrum", "backend", "design")),
    ]
    teams = {}
    for team_name, lead_key, member_keys in team_specs:
        lead = users[lead_key]
        team = Team(
            project_id=project.id,
            name=team_name,
            scrum_master_id=lead.id,
            discipline=team_name,
            review_status="pending" if fixture.get("team_review_pending") else "approved",
        )
        db.add(team)
        db.flush()
        teams[team_name] = team
        for member_key in member_keys:
            member = users[member_key]
            db.add(TeamMember(
                team_id=team.id,
                user_id=member.id,
                invitation_status="accepted",
                is_scrum_master=member.id == lead.id,
            ))

    sprints = []
    for index, status in enumerate(fixture["sprints"]):
        start, end = sprint_dates(today, index, status)
        sprint = Sprint(
            project_id=project.id,
            name=f"Sprint {index + 1:02d} · {('Foundation', 'Build', 'Release')[index]}",
            start_date=start,
            end_date=end,
            status=status,
            what_went_well="The team delivered the planned sprint scope." if status == "completed" else "",
            what_went_wrong="Dependency follow-up is captured in the task backlog." if status == "completed" else "",
            next_actions="Continue with the next approved milestone." if status == "completed" else "",
            reviewed_at=datetime.combine(end, datetime.min.time()) if status == "completed" else None,
        )
        db.add(sprint)
        sprints.append(sprint)
    db.flush()

    workstream = fixture["name"].split(" ", 1)[0]
    task_specs = [
        (f"Map {workstream} user journeys", "Product & Design", "design", "high", "standard", 5),
        (f"Build responsive {workstream} screens", "Engineering", "frontend", "high", "complex", 8),
        (f"Implement {workstream} service endpoints", "Engineering", "backend", "high", "complex", 8),
        (f"Create {workstream} interface patterns", "Product & Design", "design", "medium", "standard", 5),
        (f"Add access controls for {workstream}", "Engineering", "owner", "high", "complex", 8),
        (f"Automate {workstream} regression checks", "Quality & Launch", "scrum", "medium", "standard", 5),
        (f"Validate {workstream} accessibility", "Quality & Launch", "design", "medium", "standard", 3),
        (f"Prepare {workstream} release notes", "Quality & Launch", "backend", "low", "simple", 2),
        (f"Review {workstream} with the client", "Product & Design", "owner", "medium", "standard", 3),
    ]
    tasks = []
    contract_ready = fixture["contract_status"] == "approved"
    project_completed = project.completed_at is not None
    active_statuses = ("in_progress", "in_review", "waiting")
    for index, (title, team_name, assignee_key, priority, complexity, points) in enumerate(task_specs):
        sprint_index = index // 3 if index < 8 else None
        sprint = sprints[sprint_index] if sprint_index is not None else None
        if project_completed:
            status = "done"
        elif not contract_ready:
            status = "waiting"
        elif sprint and sprint.status == "completed":
            status = "done"
        elif sprint and sprint.status == "active":
            status = active_statuses[(index - sprint_index * 3) % len(active_statuses)]
        else:
            status = "waiting"

        completed_at = None
        if status == "done":
            if project_completed:
                days_ago = max(fixture["completed_days_ago"] + 1, (project_index * 3 + index) % 18 + 6)
            else:
                days_ago = (project_index + index) % 12 + 17
            completed_at = datetime.combine(today - timedelta(days=days_ago), datetime.min.time())
        task = Task(
            project_id=project.id,
            team_id=teams[team_name].id,
            title=title,
            description=f"Deliver and verify this work as part of the agreed {fixture['summary'].lower()}",
            status=status,
            priority=priority,
            complexity=complexity,
            story_points=points,
            estimated_hours=points * 2,
            assignee_id=users[assignee_key].id,
            sprint_id=sprint.id if sprint else None,
            project_step_id=steps[min(index // 3, len(steps) - 1)].id,
            position=index,
            completion_rewarded=status == "done",
            ai_generated=False,
            due_date=today + timedelta(days=index + 2),
            completed_at=completed_at,
            created_at=datetime.combine(today - timedelta(days=max(1, fixture["created_days_ago"] - index)), datetime.min.time()),
        )
        db.add(task)
        tasks.append(task)
    db.flush()

    pdf_path = write_demo_agreement(project)
    created_paths.append(pdf_path)
    filename = f"{project.name.lower().replace(' ', '-')}-product-owner-agreement.pdf"
    contract = Contract(
        project_id=project.id,
        uploaded_by=owner.id,
        filename=filename,
        storage_path=str(pdf_path),
        version=1,
        status=fixture["contract_status"],
    )
    db.add(contract)
    db.flush()
    for user_key in fixture["signatures"]:
        db.add(ContractSignature(contract_id=contract.id, user_id=users[user_key].id))

    for task in tasks:
        if task.status in {"in_progress", "in_review"}:
            db.add(TaskComment(
                task_id=task.id,
                user_id=task.assignee_id,
                body=f"Demo update: work is {task.status.replace('_', ' ')} and linked to the {project.stage.lower()} milestone.",
            ))
            break
    return project


def seed_auxiliary_demo_data(db, users, projects, today):
    """Add demo requests, reviews, conversations, notifications, and roster records."""
    request_specs = [
        ("client", "Mobile booking companion", "open", None),
        ("client", "Portal reporting enhancements", "approved", projects["Northstar Client Portal"]),
        ("client2", "Supplier performance insights", "open", None),
        ("client2", "Commerce checkout iteration", "owner_selected", None),
    ]
    requests = []
    for index, (client_key, name, status, project) in enumerate(request_specs):
        request = ProjectRequest(
            client_id=users[client_key].id,
            requested_owner_id=users["owner"].id,
            project_id=project.id if project else None,
            name=name,
            description=f"Demo request to exercise the {name.lower()} intake and review flow.",
            steps_json=json.dumps([
                {"name": "Discovery", "description": "Confirm goals and acceptance criteria."},
                {"name": "Design", "description": "Agree on the proposed experience."},
                {"name": "Delivery", "description": "Plan implementation and client review."},
            ]),
            target_date=today + timedelta(days=35 + index * 10),
            status=status,
        )
        db.add(request)
        requests.append(request)
    db.flush()
    db.add(ProjectRequestComment(
        request_id=requests[0].id,
        sender_id=users["client"].id,
        body="Please include a mobile-friendly availability view in the discovery discussion.",
    ))

    completed_project = projects["Meridian Analytics Dashboard"]
    for employee_key, rating, service in (("owner", 5, "Product ownership"), ("frontend", 4, "Frontend delivery"), ("design", 5, "Product design")):
        db.add(EmployeeReview(
            employee_id=users[employee_key].id,
            client_id=users["client"].id,
            project_id=completed_project.id,
            rating=rating,
            service=service,
            comment="Demo review: clear communication and a thoughtful handoff throughout delivery.",
        ))

    for project_name, client_key in (("Northstar Client Portal", "client"), ("Lumen Commerce Storefront", "client2")):
        project = projects[project_name]
        conversation = Conversation(
            kind="direct",
            subject=f"{project.name} · project updates",
            created_by=users[client_key].id,
        )
        db.add(conversation)
        db.flush()
        db.add_all([
            ConversationMember(conversation_id=conversation.id, user_id=users[client_key].id),
            ConversationMember(conversation_id=conversation.id, user_id=users["owner"].id),
        ])
        db.add_all([
            Message(
                conversation_id=conversation.id,
                sender_id=users[client_key].id,
                body=f"Can you share the next milestone update for {project.name}?",
                created_at=datetime.combine(today - timedelta(days=2), datetime.min.time()),
            ),
            Message(
                conversation_id=conversation.id,
                sender_id=users["owner"].id,
                body="The latest delivery status and sprint notes are available in the project workspace.",
                created_at=datetime.combine(today - timedelta(days=1), datetime.min.time()),
            ),
        ])

    beacon = projects["Beacon Finance Workspace"]
    db.add(CancellationRequest(
        project_id=beacon.id,
        requested_by=users["client2"].id,
        reason="Demo request to test administrator cancellation review; no real cancellation is intended.",
        status="pending_admin_review",
    ))
    roster = RosterTeam(owner_id=users["owner"].id, name="Demo delivery bench")
    db.add(roster)
    db.flush()
    for key in ("scrum", "frontend", "backend", "design"):
        db.add(RosterMember(team_id=roster.id, user_id=users[key].id, status="accepted"))

    notification_specs = [
        ("admin", "approval", "Demo approvals are ready", "Review project setup, contract, and cancellation examples.", beacon),
        ("owner", "project", "Demo portfolio refreshed", "Eight project workspaces are ready to explore.", projects["Northstar Client Portal"]),
        ("scrum", "task", "Sprint board has sample work", "Open an active sprint and review assigned tasks.", projects["Northstar Client Portal"]),
        ("frontend", "task", "Demo tasks assigned", "Review the frontend and accessibility examples.", projects["Lumen Commerce Storefront"]),
        ("backend", "task", "Demo service tasks assigned", "Review API and release tasks across your project teams.", projects["Cedar Health Scheduling"]),
        ("design", "team", "Design teams are ready", "Explore project invitations and completed project feedback.", projects["Meridian Analytics Dashboard"]),
        ("client", "contract", "Your demo agreements are available", "Review contract scope and signature states for your projects.", projects["Northstar Client Portal"]),
        ("client2", "contract", "Your demo agreements are available", "Review contract scope and signature states for your projects.", projects["Lumen Commerce Storefront"]),
    ]
    for user_key, kind, title, body, project in notification_specs:
        db.add(Notification(
            user_id=users[user_key].id,
            kind=kind,
            title=title,
            body=body,
            target=f"/projects/{project.id}",
            read_at=datetime.combine(today - timedelta(days=1), datetime.min.time()) if user_key in {"owner", "design"} else None,
        ))


def main(reset_project_data=False):
    """Reset local project workflow data and seed a complete role-based demo workspace."""
    if not reset_project_data:
        raise SystemExit("No data changed. Re-run with --reset-project-data to replace all project workflow data.")
    if is_production():
        raise SystemExit("Refusing to reset project data while APP_ENV is production.")

    Base.metadata.create_all(bind=engine)
    old_contract_paths = []
    created_paths = []
    today = date.today()
    try:
        with SessionLocal() as db:
            old_contract_paths = clear_project_workspace(db)
            users = create_demo_users(db)
            projects = {}
            for index, fixture in enumerate(PROJECT_FIXTURES):
                project = create_demo_project(db, fixture, users, today, index, created_paths)
                projects[fixture["name"]] = project
            seed_auxiliary_demo_data(db, users, projects, today)
            db.commit()
    except Exception:
        for path in created_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        raise

    remove_old_contract_files(old_contract_paths)
    print(f"Seeded {len(PROJECT_FIXTURES)} projects, 24 sprints, and 72 tasks for the demo accounts.")
    print("Reset preserved all user accounts and removed prior project workflow data.")
    print(f"Shared local password: {PASSWORD}")
    for email, *_ in DEMO_USERS:
        print(email)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local-admin", action="store_true", help="Create the local admin/admin account")
    parser.add_argument(
        "--reset-project-data",
        action="store_true",
        help="Delete existing project workflow data, then seed the full demo workspace",
    )
    args = parser.parse_args()
    if args.local_admin:
        create_local_admin()
    else:
        main(reset_project_data=args.reset_project_data)

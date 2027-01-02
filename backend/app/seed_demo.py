"""Add idempotent local demo accounts and project data for manual testing.

Run explicitly with: python -m app.seed_demo
Never run this seeder automatically in production.
"""
import argparse
import json
import os
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import select

from .config import upload_directory
from .db import Base, SessionLocal, engine
from .models import (
    Contract,
    ContractSignature,
    Conversation,
    ConversationMember,
    Message,
    Notification,
    Project,
    ProjectRequest,
    ProjectStep,
    Sprint,
    Task,
    Team,
    TeamMember,
    User,
)
from .security import hash_password, verify_password

PASSWORD = os.getenv("WEBFLOW_DEMO_PASSWORD", "WebflowDemo123!")


def write_demo_agreement(project_id):
    """Write a valid, clearly labeled local-only PDF for the seeded agreement."""
    directory = Path(upload_directory())
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"demo-project-{project_id}-owner-agreement.pdf"
    stream = (
        b"BT /F1 18 Tf 50 740 Td (LOCAL DEMO ONLY - NOT A LEGAL AGREEMENT) Tj "
        b"0 -36 Td /F1 12 Tf (Use this sample to test signatures and approval.) Tj ET"
    )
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


def seed_ready_owner_agreement(db, project, owner, client):
    """Create a ready demo agreement only when the project has no owner-issued agreement."""
    filename = "demo-northstar-owner-agreement.pdf"
    contract = db.scalar(
        select(Contract).where(
            Contract.project_id == project.id,
            Contract.uploaded_by == owner.id,
            Contract.filename == filename,
        )
    )
    if contract:
        if not Path(contract.storage_path).is_file():
            contract.storage_path = str(write_demo_agreement(project.id))
        return
    legacy_contract = db.scalar(
        select(Contract).where(
            Contract.project_id == project.id,
            Contract.uploaded_by == owner.id,
            Contract.filename == "northstar-demo-agreement.pdf",
        )
    )
    if legacy_contract:
        legacy_contract.storage_path = str(write_demo_agreement(project.id))
        legacy_contract.status = "approved"
        existing_signatures = set(
            db.scalars(
                select(ContractSignature.user_id).where(
                    ContractSignature.contract_id == legacy_contract.id
                )
            ).all()
        )
        for user_id in {client.id, owner.id} - existing_signatures:
            db.add(ContractSignature(contract_id=legacy_contract.id, user_id=user_id))
        return
    existing_owner_agreement = db.scalar(
        select(Contract.id)
        .where(Contract.project_id == project.id, Contract.uploaded_by == owner.id)
        .limit(1)
    )
    if existing_owner_agreement:
        return
    path = write_demo_agreement(project.id)
    latest_version = db.scalar(
        select(Contract.version)
        .where(Contract.project_id == project.id)
        .order_by(Contract.version.desc(), Contract.id.desc())
        .limit(1)
    ) or 0
    contract = Contract(
        project_id=project.id,
        uploaded_by=owner.id,
        filename=filename,
        storage_path=str(path),
        version=latest_version + 1,
        status="approved",
    )
    db.add(contract)
    db.flush()
    for user_id in {client.id, owner.id}:
        db.add(ContractSignature(contract_id=contract.id, user_id=user_id))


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


def main():
    """Create or refresh the named local demo workspace records idempotently."""
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        specs = [
            ("demo.admin@example.com", "Demo Admin", "admin", "", 8, ["Workspace administration"], ["Studio operations dashboard"]),
            ("demo.owner@example.com", "Avery Owner", "employee", "product_owner", 7, ["Product ownership", "Web strategy"], ["Northstar client portal", "Lumen commerce site"]),
            ("demo.scrum@example.com", "Morgan Scrum", "employee", "scrum_master", 6, ["Agile delivery", "Team facilitation"], ["Northstar client portal"]),
            ("demo.frontend@example.com", "Riley Frontend", "employee", "", 5, ["React", "Accessibility"], ["Northstar client portal"]),
            ("demo.backend@example.com", "Casey Backend", "employee", "", 5, ["Python", "APIs", "MySQL"], ["Northstar client portal"]),
            ("demo.design@example.com", "Jamie Designer", "employee", "scrum_master", 4, ["UI design", "Prototyping"], ["Northstar client portal"]),
            ("demo.client@example.com", "Taylor Client", "client", "", 1, ["Client"], ["Northstar client portal"]),
            ("demo.client2@example.com", "Jordan Client", "client", "", 1, ["Client"], ["Lumen commerce site"]),
        ]
        users = {}
        for email, name, role, tags, level, services, portfolio in specs:
            legacy_email = email.replace("@example.com", "@webflow.local")
            user = db.scalar(select(User).where(User.email.in_([email, legacy_email])))
            if not user:
                user = User(name=name, email=email, password_hash=hash_password(PASSWORD), role=role)
                db.add(user)
            else:
                # Keep reruns usable when WEBFLOW_DEMO_PASSWORD is changed.
                user.password_hash = hash_password(PASSWORD)
                user.email = email
            user.name = name
            user.role = role
            user.tags = tags
            user.level = level
            user.services_json = json.dumps(services)
            case_studies = []
            for item in portfolio:
                title = item.get("title", "") if isinstance(item, dict) else item
                lower_title = title.lower()
                if "portal" in lower_title:
                    images = ["/portfolio/client-portal.svg", "/portfolio/design-system.svg"]
                elif "commerce" in lower_title or "lumen" in lower_title:
                    images = ["/portfolio/commerce-dashboard.svg", "/portfolio/client-portal.svg"]
                else:
                    images = ["/portfolio/design-system.svg", "/portfolio/commerce-dashboard.svg"]
                case_studies.append({"title": title, "service": services[0] if services else "Delivery", "description": f"Contributed to {title} with a focus on {services[0].lower() if services else 'product delivery'}. This case study shows the project outcome and how the work fits into the wider product experience.", "image_urls": images, "external_urls": []})
            user.portfolio_json = json.dumps(case_studies)
            user.active = True
            users[email] = user
        db.flush()

        def project_for(name, client, owner):
            """Return a demo project with its delivery steps initialized."""
            project = db.scalar(select(Project).where(Project.name == name, Project.client_id == client.id))
            if not project:
                project = Project(name=name, client_id=client.id, owner_id=owner.id)
                db.add(project)
            project.owner_id = owner.id
            project.description = f"Demo delivery workspace for {name}."
            project.target_date = date.today() + timedelta(days=45)
            project.stage = "Development"
            project.progress = 45 if name.startswith("Northstar") else 15
            project.setup_status = "approved"
            db.flush()
            if not db.scalar(select(ProjectStep).where(ProjectStep.project_id == project.id)):
                for position, (step, description, progress) in enumerate([
                    ("Discovery & design", "Plan the experience and approve the interface.", 100),
                    ("Development", "Build the application and connect its services.", 45),
                    ("Quality & launch", "Test, optimise, and prepare deployment.", 0),
                ]):
                    db.add(ProjectStep(project_id=project.id, name=step, description=description, position=position, progress=progress))
            return project

        owner = users["demo.owner@example.com"]
        scrum = users["demo.scrum@example.com"]
        frontend = users["demo.frontend@example.com"]
        backend = users["demo.backend@example.com"]
        designer = users["demo.design@example.com"]
        client = users["demo.client@example.com"]
        client2 = users["demo.client2@example.com"]
        first = project_for("Northstar client portal", client, owner)
        second = project_for("Lumen commerce site", client2, owner)
        third = project_for("Harbor booking platform", client, owner)
        third.setup_status = "pending_admin_review"
        third.stage = "Discovery"
        third.progress = 10

        team_specs = [
            (first, "Product design", designer, [designer, scrum, owner]),
            (first, "Frontend", scrum, [frontend, scrum, owner]),
            (first, "Backend", scrum, [backend, scrum, owner]),
            (second, "Frontend", scrum, [frontend, scrum, owner]),
            (second, "Content & SEO", scrum, [scrum, designer]),
            (third, "Product design", designer, [designer, owner]),
            (third, "Frontend", scrum, [frontend, scrum]),
        ]
        teams = {}
        for project, name, lead, members in team_specs:
            team = db.scalar(select(Team).where(Team.project_id == project.id, Team.name == name))
            if not team:
                team = Team(project_id=project.id, name=name, scrum_master_id=lead.id, discipline=name)
                db.add(team)
            team.scrum_master_id = lead.id
            team.discipline = name
            team.review_status = "approved"
            db.flush()
            teams[(project.id, name)] = team
            for member in members:
                membership = db.scalar(select(TeamMember).where(TeamMember.team_id == team.id, TeamMember.user_id == member.id))
                if not membership:
                    membership = TeamMember(team_id=team.id, user_id=member.id, is_scrum_master=member.id == lead.id)
                    db.add(membership)
                membership.invitation_status = "pending" if (
                    project.id == second.id and name == "Content & SEO" and member.id != lead.id
                    or project.id == third.id and member.id != lead.id
                ) else "accepted"
                membership.is_scrum_master = member.id == lead.id

        db.flush()
        for project in (first, second, third):
            sprint = db.scalar(
                select(Sprint)
                .where(Sprint.project_id == project.id)
                .order_by(Sprint.id)
                .limit(1)
            )
            if not sprint:
                sprint = Sprint(project_id=project.id, name="Sprint 01 · Delivery", start_date=date.today(), end_date=date.today() + timedelta(days=13))
                db.add(sprint)
                db.flush()
            sprint.status = "planned"
            task_specs = [
                ("Build responsive navigation", "Implement and verify the shared responsive navigation.", "high", "standard", 5, frontend if project != third else None, sprint.id),
                ("Review accessibility states", "Check keyboard, focus, and screen reader behaviour.", "medium", "complex", 8, scrum, sprint.id),
                ("Prepare client journey wireframes", "Map the main booking and account journeys.", "high", "standard", 3, None, sprint.id),
                ("Document API error responses", "Record expected validation and permission responses.", "low", "simple", 2, None, None),
            ]
            for title, description, priority, complexity, points, assignee, sprint_id in task_specs:
                task_title = f"{title} · {project.name}"
                task = db.scalar(select(Task).where(Task.project_id == project.id, Task.title == task_title))
                legacy_task = db.scalar(select(Task).where(Task.project_id == project.id, Task.title == title))
                if not task:
                    task = legacy_task or Task(project_id=project.id)
                    task.title = task_title
                    db.add(task)
                seeded_tasks = [task]
                if legacy_task and legacy_task.id != task.id:
                    seeded_tasks.append(legacy_task)
                for seeded_task in seeded_tasks:
                    seeded_task.team_id = teams[(project.id, "Frontend")].id
                    seeded_task.description = description
                    seeded_task.status = "waiting"
                    seeded_task.priority = priority
                    seeded_task.complexity = complexity
                    seeded_task.story_points = points
                    seeded_task.estimated_hours = points * 2
                    seeded_task.assignee_id = assignee.id if assignee else None
                    seeded_task.sprint_id = sprint_id
                    seeded_task.completed_at = None
                    seeded_task.completion_rewarded = False
                    seeded_task.ai_generated = title == "Review accessibility states"

        seed_ready_owner_agreement(db, first, owner, client)

        request = db.scalar(select(ProjectRequest).where(
            ProjectRequest.client_id == client.id,
            ProjectRequest.name == "Harbor booking platform discovery",
        ))
        if not request:
            db.add(ProjectRequest(
                client_id=client.id,
                requested_owner_id=owner.id,
                project_id=third.id,
                name="Harbor booking platform discovery",
                description="Mock request for testing the client request and product-owner review flow.",
                steps_json=json.dumps([
                    {"name": "Discovery", "description": "Confirm goals and user needs."},
                    {"name": "Design", "description": "Agree on the booking experience."},
                    {"name": "Development", "description": "Build the first usable release."},
                ]),
                target_date=date.today() + timedelta(days=75),
                status="open",
            ))

        if not db.scalar(select(Conversation).join(ConversationMember).where(ConversationMember.user_id == client.id, Conversation.subject == "Northstar project updates")):
            conversation = Conversation(kind="direct", subject="Northstar project updates", created_by=client.id)
            db.add(conversation)
            db.flush()
            db.add_all([ConversationMember(conversation_id=conversation.id, user_id=client.id), ConversationMember(conversation_id=conversation.id, user_id=owner.id)])
            db.add(Message(conversation_id=conversation.id, sender_id=owner.id, body="Welcome to the Northstar project workspace. The delivery plan and first sprint are ready to review."))

        if not db.scalar(select(Notification).where(Notification.user_id == client.id, Notification.title == "Your project workspace is ready")):
            db.add(Notification(user_id=client.id, kind="project", title="Your project workspace is ready", body="Northstar client portal is active. Open the project to follow delivery progress.", target=f"/projects/{first.id}"))
        db.commit()
        print("Demo records are ready.")
        print(f"Shared local password: {PASSWORD}")
        for email, *_ in specs:
            print(email)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local-admin", action="store_true", help="Create the local admin/admin account")
    if parser.parse_args().local_admin:
        create_local_admin()
    else:
        main()

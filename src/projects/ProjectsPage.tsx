import Progress from '../components/Progress';
import Avatar from '../components/Avatar';
import { ArrowRight, CalendarDays, FolderKanban, MessageSquareText, Plus } from 'lucide-react';
import { projectStatus } from './projectStatus';
import EmptyState from '../components/EmptyState';
import { people } from '../data/people';

// Show project summaries and link people to the workspace for each project.
export function ProjectsPage({
  role,
  canStartProject,
  projects,
  projectTeams = {},
  apiPeople = [],
  setActiveProject,
  setView,
  setModal,
}: {
  role: string;
  canStartProject: boolean;
  projects: any[];
  projectTeams?: Record<string, any[]>;
  apiPeople?: any[];
  setActiveProject: (projectId: string | number) => void;
  setView: (view: string) => void;
  setModal: (modal: string) => void;
}) {
  const isClient = role === 'Client';

  return (
    <div className="projects-page">
      <div className="panel-heading page-section-heading">
        <div>
          <h2>{isClient ? 'Project overview' : 'All projects'}</h2>
          <p>
            {isClient
              ? 'Your delivery plan, shared with your team.'
              : "Your team's client work and delivery status."}
          </p>
        </div>
        {canStartProject && (
          <button className="primary-button small-button" onClick={() => setModal('project')}>
            <Plus size={15} /> New project
          </button>
        )}
      </div>

      <div className={`project-cards${projects.length ? '' : ' projects-empty'}`}>
        {projects.length ? projects.map((project) => {
          const memberIds = [
            ...new Set((projectTeams[project.id] || []).flatMap((team) => team.members || [])),
          ];
          const members = memberIds
            .map((member) => {
              const id = typeof member === 'object' ? member.user_id ?? member.id : member;
              return apiPeople.find((person) => String(person.id) === String(id)) || people[id];
            })
            .filter(Boolean);
          return (
            <button
              className="project-card"
              key={project.id}
              onClick={() => {
                setActiveProject(project.id);
                setView('Project workspace');
              }}
            >
              <div className="project-card-top">
                <span className={`project-glyph ${project.color}`}>
                  <FolderKanban size={17} />
                </span>
                <span className="stage-badge">{projectStatus(project) || project.stage}</span>
              </div>
              <h3>{project.name}</h3>
              <p>{project.description}</p>
              <div className="project-card-client">
                <span>CLIENT</span>
                <b>{project.client}</b>
              </div>
              <div className="project-card-progress">
                <div>
                  <span>Project progress</span>
                  <b>{project.progress}%</b>
                </div>
                <Progress value={project.progress} />
              </div>
              <div className="project-card-foot">
                <div className="avatar-cluster" aria-label={`${members.length} project team members`}>
                  {members.slice(0, 3).map((member, index) => (
                    <Avatar
                      key={member.id || member.initials || index}
                      id={member.id || member.initials || member.name}
                      name={member.name}
                      size="mini-avatar"
                    />
                  ))}
                  {members.length > 3 && (
                    <span className="avatar extra-avatar">+{members.length - 3}</span>
                  )}
                  {!members.length && <span className="avatar extra-avatar">—</span>}
                </div>
                <span>
                  <CalendarDays size={13} /> {project.due}
                </span>
              </div>
            </button>
          );
        }) : (
          <EmptyState
            icon={FolderKanban}
            title={isClient ? 'No projects yet' : 'No projects available'}
            text={isClient ? 'Your project workspace will appear here once a project is assigned.' : 'Projects you can access will appear here.'}
          />
        )}
      </div>

      {isClient && (
        <button className="client-contact" onClick={() => setView('Messages')}>
          <MessageSquareText size={17} />
          <span>
            <b>Have a question about a project?</b>
            <small>Your project owner is here to help.</small>
          </span>
          <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}

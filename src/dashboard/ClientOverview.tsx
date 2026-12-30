import Stat from '../components/Stat';
import { Activity, ArrowRight, CalendarDays, FolderKanban, MessageSquareText } from 'lucide-react';
import { ProjectsPage } from '../projects/ProjectsPage';

// Give clients a quick view of project progress, the next milestone, and completed work.
export function ClientOverview({
  projects,
  tasks = [],
  projectTeams,
  apiPeople,
  canStartProject,
  setActiveProject,
  setView,
  setModal,
}) {
  const progress = projects.length
    ? Math.round(projects.reduce((sum, project) => sum + (project.progress || 0), 0) / projects.length)
    : 0;
  const nextProject = projects
    .filter((project) => project.due && project.due !== 'TBD')
    .sort((left, right) => String(left.due).localeCompare(String(right.due)))[0];
  const completedTasks = tasks.filter((task) => task.status === 'Done').length;

  return (
    <>
      <div className="stats-grid client-stats">
        <Stat
          icon={FolderKanban}
          tint="violet"
          label="Your projects"
          onClick={() => setView('My projects')}
          value={String(projects.length).padStart(2, '0')}
          trend="All your work, in one place"
        />
        <Stat
          icon={Activity}
          tint="mint"
          label="Overall progress"
          onClick={() => setView('My projects')}
          value={`${progress}%`}
          trend="Across your projects"
        />
        <Stat
          icon={CalendarDays}
          tint="blue"
          label="Next milestone"
          onClick={() => {
            if (!nextProject) return setView('My projects');
            setActiveProject(nextProject.id);
            setView('Project workspace');
          }}
          value={nextProject?.due || '—'}
          trend={nextProject?.name || 'No scheduled milestone'}
        />
        <Stat
          icon={MessageSquareText}
          tint="amber"
          label="Tasks completed"
          onClick={() => setView('My projects')}
          value={String(completedTasks).padStart(2, '0')}
          trend="Across your active project"
        />
      </div>

      <div className="client-welcome">
        <div className="client-welcome-art">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="art-star">✳</div>
        </div>
        <div>
          <span className="eyebrow">YOUR PROJECTS, AT A GLANCE</span>
          <h2>Good work is taking shape.</h2>
          <p>
            Follow each milestone, share feedback with your team, and know exactly what’s happening next.
          </p>
        </div>
        <button className="text-button" onClick={() => setView('My projects')}>
          Explore projects <ArrowRight size={15} />
        </button>
      </div>

      <ProjectsPage
        role="Client"
        canStartProject={canStartProject}
        projects={projects}
        projectTeams={projectTeams}
        apiPeople={apiPeople}
        setActiveProject={setActiveProject}
        setView={setView}
        setModal={setModal}
      />
    </>
  );
}

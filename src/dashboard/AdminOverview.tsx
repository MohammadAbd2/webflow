import Stat from '../components/Stat';
import Avatar from '../components/Avatar';
import Progress from '../components/Progress';
import ActivityFeed from '../components/ActivityFeed';
import EmptyState from '../components/EmptyState';
import {
  Activity,
  ArrowRight,
  FolderKanban,
  MoreHorizontal,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AttentionItems } from './AttentionItems';

// Summarize active projects, items awaiting approval and recent activity.
export function AdminOverview({
  switchView,
  projects,
  apiPeople,
  approvalCount,
  authUser,
  accountTotals,
  tasks,
  setActiveProject,
  canStartProject,
  setModal,
  contractFiles,
  cancellationRequests,
  workspaceLoading,
  workspaceError,
}) {
  return (
    <>
      {' '}
      <div className="stats-grid">
        <Stat
          icon={FolderKanban}
          tint="violet"
          label="Active projects"
          onClick={() => switchView('Projects')}
          value={String(
            projects.filter(
              (p) =>
                p.teamSetupStatus === 'Approved' &&
                !p.completedAt &&
                !['Cancelled', 'approved'].includes(p.cancellationStatus),
            ).length,
          ).padStart(2, '0')}
          trend={workspaceLoading ? 'Loading projects…' : 'Approved for delivery'}
        />
        <Stat
          icon={Users}
          tint="blue"
          label="Team members"
          onClick={() => switchView('People & teams')}
          value={String(accountTotals?.employee ?? apiPeople.filter((person) => person.role === 'employee').length).padStart(
            2,
            '0',
          )}
          trend="Employee accounts"
        />
        <Stat
          icon={ShieldCheck}
          tint="amber"
          label="Needs your review"
          onClick={() => switchView('Approvals')}
          value={String(approvalCount).padStart(2, '0')}
          trend="Projects, contracts, cancellations"
          alert={approvalCount > 0}
        />
        <Stat
          icon={Activity}
          tint="mint"
          label="Tasks completed"
          onClick={() => switchView('Task queue')}
          value={String(
            (authUser ? tasks.filter((task) => task.serverId) : tasks).filter(
              (task) => task.status === 'Done',
            ).length,
          ).padStart(2, '0')}
          trend="Across loaded projects"
        />
      </div>
      <div className="overview-grid">
        <div className="panel projects-panel">
          <div className="panel-heading">
            <div>
              <h2>Active projects</h2>
              <p>Keep every client delivery moving.</p>
            </div>
            <button className="text-button" onClick={() => switchView('Projects')}>
              All projects <ArrowRight size={15} />
            </button>
          </div>
          <div className="project-table">
            <div className="table-head">
              <span>PROJECT</span>
              <span>OWNER</span>
              <span>STAGE</span>
              <span>PROGRESS</span>
              <span>HEALTH</span>
              <span />
            </div>
            {projects.length ? projects.map((p) => (
              <button
                className="project-row"
                key={p.id}
                onClick={() => {
                  setActiveProject(p.id);
                  switchView('Project workspace');
                }}
              >
                <span className="project-cell">
                  <i className={`project-glyph ${p.color}`}>
                    <FolderKanban size={16} />
                  </i>
                  <span>
                    <b>{p.name}</b>
                    <small>{p.client}</small>
                  </span>
                </span>
                <span className="owner-cell">
                  <Avatar id={p.ownerUserId || p.owner} name={p.owner} size="mini-avatar" /> {p.owner}
                </span>
                <span>
                  <span className={`stage-badge ${p.stage.toLowerCase().replaceAll(' ', '-')}`}>
                    {p.stage}
                  </span>
                </span>
                <span className="progress-cell">
                  <div className="progress-value">{p.progress}%</div>
                  <Progress value={p.progress} />
                </span>
                <span>
                  <i className="health-dot" /> {p.health}
                </span>
                <MoreHorizontal size={18} className="row-more" />
              </button>
            )) : (
              <EmptyState
                icon={FolderKanban}
                title={workspaceLoading ? 'Loading projects' : 'No projects available'}
                text={workspaceError || 'Projects you can access will appear here.'}
              />
            )}
          </div>
          {canStartProject && (
            <button className="new-project-row" onClick={() => setModal('project')}>
              <Plus size={16} /> Create a new project
            </button>
          )}
        </div>
        <div className="right-column">
          <div className="panel attention-panel">
            <div className="panel-heading">
              <div>
                <h2>
                  Needs attention{' '}
                  {approvalCount > 0 && <span className="count-bubble">{approvalCount}</span>}
                </h2>
                <p>Keep approvals and reviews moving.</p>
              </div>
              <button className="icon-plain" title="Open reports" onClick={() => switchView('Reports')}>
                <MoreHorizontal size={18} />
              </button>
            </div>
            <AttentionItems
              projects={projects}
              contracts={contractFiles}
              cancellationRequests={cancellationRequests}
              onNavigate={switchView}
              live={!!authUser}
            />{' '}
            <button className="attention-footer" onClick={() => switchView('Approvals')}>
              Review all requests <ArrowRight size={14} />
            </button>
          </div>
          <div className="panel activity-panel">
            <div className="panel-heading">
              <div>
                <h2>Recent activity</h2>
                <p>The latest across your workspace.</p>
              </div>
              <button
                className="icon-plain"
                title="View activity report"
                onClick={() => switchView('Reports')}
              >
                <MoreHorizontal size={18} />
              </button>
            </div>
            <ActivityFeed authUser={authUser} />
          </div>
        </div>
      </div>
    </>
  );
}

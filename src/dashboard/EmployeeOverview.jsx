import Stat from '../components/Stat';
import EmptyState from '../components/EmptyState';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCheck,
  FolderKanban,
  ListTodo,
  Zap,
} from 'lucide-react';
import { TaskCard } from '../tasks/TaskCard';

// Summarize an employee's current work and show invitations that need a response.
export function EmployeeOverview({
  invites,
  inviteAction,
  invitationsLoading = false,
  invitationsError = '',
  tasks,
  setView,
  setSelectedTask,
  authUser,
}) {
  const completedTasks = tasks.filter((task) => task.status === 'Done').length;
  const activeTasks = tasks.filter((task) => task.status === 'In progress').length;
  const contributorLevel = authUser?.level || 1;
  const focusTask = tasks.find((task) => task.status === 'In progress') || tasks[0];

  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> TEAM MEMBER PORTAL
          </div>
          <h1>Your work, in one place.</h1>
          <p className="lead">Pick up where you left off and keep good work moving.</p>
        </div>
        <button className="secondary-button" onClick={() => setView('My growth')}>
          <Zap size={16} /> Level {contributorLevel} · Contributor
        </button>
      </div>

      <div className="stats-grid">
        <Stat
          icon={ListTodo}
          tint="violet"
          label="Tasks in progress"
          onClick={() => setView('My tasks')}
          value={String(activeTasks).padStart(2, '0')}
          trend="One active task at a time"
        />
        <Stat
          icon={CheckCheck}
          tint="mint"
          label="Tasks completed"
          onClick={() => setView('My tasks')}
          value={String(completedTasks).padStart(2, '0')}
          trend="Across your assigned work"
        />
        <Stat
          icon={Zap}
          tint="amber"
          label="Contributor level"
          onClick={() => setView('My growth')}
          value={String(contributorLevel).padStart(2, '0')}
          trend="Based on completed work"
        />
        <Stat
          icon={BriefcaseBusiness}
          tint="blue"
          label="Project invitations"
          onClick={() => setView('Invitations')}
          value={String(invites.length).padStart(2, '0')}
          trend={invitationsLoading ? 'Loading invitations…' : 'Review your open invitations'}
        />
      </div>

      <div className="employee-grid">
        <section className="panel invite-panel">
          <div className="panel-heading">
            <div>
              <h2>
                Project invitations <span className="count-bubble">{invites.length}</span>
              </h2>
              <p>Review the teams that would like you on board.</p>
            </div>
          </div>

          {invitationsLoading ? (
            <p className="activity-empty" role="status">Loading invitations…</p>
          ) : invitationsError ? (
            <p className="auth-error" role="alert">{invitationsError}</p>
          ) : invites.length ? (
            invites.map((invite) => (
              <article className="invite-card" key={invite.id}>
                <div className="invite-project-mark">
                  <FolderKanban size={18} />
                </div>
                <div className="invite-copy">
                  <b>{invite.project}</b>
                  <small>
                    {invite.team} team · invited by {invite.owner}
                  </small>
                  <span>
                    <span className="role-chip">{invite.role}</span>
                    <span>
                      <CalendarDays size={13} /> Respond by {invite.due}
                    </span>
                  </span>
                </div>
                <div className="invite-actions">
                  <button className="decline-button" onClick={() => inviteAction(invite.id, false)}>
                    Decline
                  </button>
                  <button className="accept-button" onClick={() => inviteAction(invite.id, true)}>
                    <Check size={14} /> Accept
                  </button>
                </div>
              </article>
            ))
          ) : (
            <EmptyState
              icon={CheckCheck}
              title="All caught up"
              text="There are no pending project invitations."
            />
          )}
        </section>

        <section className="panel task-focus">
          <div className="panel-heading">
            <div>
              <h2>Pick up where you left off</h2>
              <p>Your current focus task.</p>
            </div>
          </div>
          <TaskCard task={focusTask} onClick={setSelectedTask} />
          <button className="attention-footer" onClick={() => setView('My tasks')}>
            See all my tasks <ArrowRight size={14} />
          </button>
        </section>
      </div>
    </>
  );
}

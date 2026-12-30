import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { roadmapStageMetrics } from './roadmapStageMetrics';

// Let authorized project participants update roadmap stage progress.
export function RoadmapControls({ project, authUser, teams = [], tasks, notify }) {
  const [steps, setSteps] = useState(project.steps || []);
  const [busy, setBusy] = useState(null);
  useEffect(() => setSteps(project.steps || []), [project.id, project.steps]);
  const isProjectOwner =
    String(project.ownerUserId) === String(authUser?.id) && authUser?.tags?.includes('product_owner');
  const leadsProjectTeam = teams.some(
    (team) => String(team.lead ?? team.scrumMasterId) === String(authUser?.id),
  );
  const canManage =
    authUser?.role === 'admin' ||
    (authUser?.role === 'employee' &&
      (isProjectOwner || (authUser.tags?.includes('scrum_master') && leadsProjectTeam)));

  // Save a roadmap stage’s new completion percentage.
  const setProgress = async (step, index, progress) => {
    if (!canManage || busy !== null) return;
    const next = steps.map((item, itemIndex) =>
      itemIndex === index
        ? {
            ...item,
            progress,
            status: progress === 100 ? 'done' : progress === 0 ? 'todo' : 'in_progress',
          }
        : item,
    );
    setBusy(index);
    try {
      if (project.serverId && step.id)
        await workspaceRequest(`/projects/${project.serverId}/steps/${step.id}?progress=${progress}`, {
          method: 'PATCH',
        });
      setSteps(next);
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="panel roadmap-controls">
      <div className="panel-heading">
        <div>
          <h2>Delivery roadmap</h2>
          <p>Stage progress follows its tagged tasks; empty stages can be updated by project managers.</p>
        </div>
        <span className="roadmap-access">
          {canManage ? 'Manager access' : 'Project progress'}
        </span>
      </div>
      <div className="roadmap-stage-list">
        {steps.map((step, index) => {
          const { stageTasks, completed, progress, status } = roadmapStageMetrics(step, tasks);
          const circumference = 2 * Math.PI * 15;
          return (
            <article className={`roadmap-stage ${status}`} key={step.id || step.name}>
              <div className="roadmap-stage-heading">
                <span
                  className={`roadmap-progress ${status}`}
                  role="img"
                  aria-label={`${step.name}: ${progress}% complete, ${status === 'done' ? 'done' : status === 'in_progress' ? 'in progress' : 'to do'}`}
                >
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <circle className="roadmap-progress-track" cx="20" cy="20" r="15" />
                    <circle
                      className="roadmap-progress-value"
                      cx="20"
                      cy="20"
                      r="15"
                      strokeDasharray={circumference}
                      strokeDashoffset={circumference * (1 - progress / 100)}
                    />
                    <text x="20" y="20">
                      {progress}%
                    </text>
                  </svg>
                </span>
                <div>
                  <b>{step.name}</b>
                  <small>
                    {stageTasks.length
                      ? `${completed} of ${stageTasks.length} tasks done`
                      : step.description || 'No tasks tagged to this stage yet'}
                  </small>
                </div>
                <span className={`roadmap-status ${status}`}>
                  {status === 'done' ? 'Done' : status === 'in_progress' ? 'In progress' : 'To do'}
                </span>
              </div>
              {canManage && !stageTasks.length && (
                <div className="roadmap-status-actions">
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={status === 'todo' ? 'selected' : ''}
                    onClick={() => setProgress(step, index, 0)}
                  >
                    To do
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={status === 'in_progress' ? 'selected' : ''}
                    onClick={() => setProgress(step, index, 50)}
                  >
                    In progress
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={status === 'done' ? 'selected' : ''}
                    onClick={() => setProgress(step, index, 100)}
                  >
                    Done
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

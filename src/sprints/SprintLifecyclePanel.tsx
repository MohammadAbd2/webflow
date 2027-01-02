import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { LockKeyhole } from 'lucide-react';
import { SprintReviewForm } from './SprintReviewForm';

// Manage sprint state and explain which lifecycle actions are available.
export function SprintLifecyclePanel({
  project,
  authUser,
  teams,
  contractApproved,
  contractLockMessage,
  notify,
  onChanged,
}) {
  const [sprints, setSprints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const canManage =
    authUser?.role === 'admin' ||
    (authUser?.role === 'employee' &&
      ((String(authUser.id) === String(project.ownerUserId) &&
        authUser.tags?.includes('product_owner')) ||
        (authUser.tags?.includes('scrum_master') &&
          teams?.some((team) => String(team.lead) === String(authUser.id)))));
  useEffect(() => {
    let active = true;
    workspaceRequest(`/projects/${project.serverId}/sprints`)
      .then((rows) => {
        if (active)
          setSprints(
            rows
              .map((row) => ({ ...row, start: row.start_date, end: row.end_date }))
              .sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id),
          );
      })
      .catch((error) => {
        if (active) notify(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.serverId, notify]);
  const running = sprints.find((sprint) => sprint.status === 'active');
  const startable = sprints.find(
    (sprint) =>
      sprint.status !== 'completed' &&
      sprint.status !== 'active' &&
      !sprints.some(
        (other) =>
          other.status !== 'completed' &&
          other.id !== sprint.id &&
          (other.start < sprint.start || (other.start === sprint.start && other.id < sprint.id)),
      ),
  );

  // Start the selected sprint and refresh its lifecycle controls.
  const start = async (sprint) => {
    setStarting(sprint.id);
    try {
      const updated = await workspaceRequest(
        `/projects/${project.serverId}/sprints/${sprint.id}/start`,
        { method: 'POST' },
      );
      setSprints((rows) => rows.map((row) => (row.id === sprint.id ? { ...row, ...updated } : row)));
      notify(`${sprint.name} started.`);
      onChanged();
    } catch (error) {
      notify(error.message);
    } finally {
      setStarting(null);
    }
  };

  // Return a finished sprint to active work.
  const reopen = async (sprint) => {
    setStarting(sprint.id);
    try {
      const updated = await workspaceRequest(
        `/projects/${project.serverId}/sprints/${sprint.id}/reopen`,
        { method: 'POST' },
      );
      setSprints((rows) => rows.map((row) => (row.id === sprint.id ? { ...row, ...updated } : row)));
      notify(`${sprint.name} reopened.`);
      onChanged();
    } catch (error) {
      notify(error.message);
    } finally {
      setStarting(null);
    }
  };
  if (loading || !sprints.length) return null;
  return (
    <section className="panel sprint-lifecycle-panel">
      <div className="panel-heading">
        <div>
          <span className="sprint-planning-eyebrow">SPRINT CONTROL</span>
          <h2>Sprint schedule</h2>
          <p>Only one sprint can be active; later sprints unlock in sequence.</p>
        </div>
      </div>
      <div className="sprint-lifecycle-list">
        {sprints.map((sprint, index) => {
          const isRunning = sprint.status === 'active';
          const completed = sprint.status === 'completed';
          const locked = !completed && !isRunning && sprint !== startable;
          let refreshed = false;

          // Replace the reviewed sprint with the updated record.
          const saveReview = (updated) => {
            setSprints((rows) =>
              rows.map((row) =>
                row.id === updated.id
                  ? { ...row, ...updated, start: updated.start_date, end: updated.end_date }
                  : row,
              ),
            );
            if (updated.id === sprint.id && !refreshed) {
              refreshed = true;
              setReviewing(null);
              onChanged();
            }
          };
          return (
            <div className="sprint-lifecycle-item" key={sprint.id}>
              <div
                className={`sprint-lifecycle-row ${isRunning ? 'running' : completed ? 'completed' : locked ? 'locked' : ''}`}
              >
                <span className="sprint-lifecycle-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="sprint-lifecycle-copy">
                  <b>{sprint.name}</b>
                  <small>
                    {sprint.start} – {sprint.end}
                  </small>
                </span>
                <span
                  className={`sprint-lifecycle-status ${isRunning ? 'running' : completed ? 'completed' : locked ? 'locked' : ''}`}
                >
                  {isRunning
                    ? 'In progress'
                    : completed
                      ? 'Closed'
                      : locked
                        ? 'Locked'
                        : 'Ready to start'}
                </span>
                {canManage && completed ? (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!contractApproved || Boolean(running) || starting !== null}
                    onClick={() => reopen(sprint)}
                  >
                    {starting === sprint.id ? 'Reopening…' : 'Reopen sprint'}
                  </button>
                ) : canManage && isRunning ? (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setReviewing(reviewing === sprint.id ? null : sprint.id)}
                  >
                    {reviewing === sprint.id ? 'Hide review' : 'Review & close'}
                  </button>
                ) : (
                  canManage && (
                    <button
                      type="button"
                      className={sprint === startable ? 'primary-button' : 'secondary-button'}
                      disabled={!contractApproved || locked || Boolean(running) || starting !== null}
                      onClick={() => start(sprint)}
                    >
                      {starting === sprint.id ? (
                        'Starting…'
                      ) : sprint === startable ? (
                        'Start sprint'
                      ) : (
                        <>
                          <LockKeyhole size={13} /> Locked
                        </>
                      )}
                    </button>
                  )
                )}
              </div>
              {reviewing === sprint.id && (
                <SprintReviewForm
                  sprint={sprint}
                  project={project}
                  notify={notify}
                  onSaved={saveReview}
                />
              )}
            </div>
          );
        })}
      </div>
      {!contractApproved && (
        <p className="sprint-lock-note">
          <LockKeyhole size={15} /> {contractLockMessage}
        </p>
      )}
    </section>
  );
}

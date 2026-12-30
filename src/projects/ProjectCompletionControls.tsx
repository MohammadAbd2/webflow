import { useState } from 'react';
import { projectStatus } from './projectStatus';
import { Check } from 'lucide-react';

// Show completion actions that match the signed-in user's project permissions.
export function ProjectCompletionControls({ project, authUser, onChange }) {
  const [busy, setBusy] = useState(false);
  if (!project.serverId) return null;

  const isClient = authUser?.role === 'client' && authUser.id === project.clientUserId;
  const isOwner = authUser?.role === 'employee' && authUser.id === project.ownerUserId;
  const isAdmin = authUser?.role === 'admin';
  const canManage = isClient || isOwner || isAdmin;
  const status = projectStatus(project);
  const awaitingClient = Boolean(project.completionDueAt && !project.completedAt);
  const canComplete =
    canManage && !project.completedAt && (isAdmin || (isClient ? awaitingClient : !awaitingClient));

  // Keep the action buttons locked while the server saves a status change.
  async function updateStatus(action) {
    setBusy(true);
    try {
      await onChange(project, action);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel project-completion" aria-label="Project status">
      <div>
        <b>{status || 'Open'}</b>
        {awaitingClient && status !== 'Cancelled' && (
          <small>
            Automatic completion on{' '}
            {new Date(project.completionDueAt).toLocaleDateString(undefined, { dateStyle: 'medium' })} if
            the client has not confirmed.
          </small>
        )}
      </div>
      {canManage && (
        <div className="completion-actions">
          {canComplete && status !== 'Cancelled' && (
            <button className="primary-button" disabled={busy} onClick={() => updateStatus('complete')}>
              <Check size={16} /> {isClient ? 'Confirm completion' : 'Mark as completed'}
            </button>
          )}
          {isAdmin && status !== 'Cancelled' && (
            <button className="decline-button" disabled={busy} onClick={() => updateStatus('cancel')}>
              Cancel project
            </button>
          )}
          {(awaitingClient || project.completedAt || status === 'Cancelled') && (
            <button className="secondary-button" disabled={busy} onClick={() => updateStatus('reopen')}>
              Reopen project
            </button>
          )}
        </div>
      )}
    </section>
  );
}

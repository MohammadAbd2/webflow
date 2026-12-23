import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { Check } from 'lucide-react';

// List outstanding invitations to reusable teams.
export function RosterInvitations({ notify }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    workspaceRequest('/roster-invitations', { signal: controller.signal })
      .then(setRows)
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, []);

  // Send the employee’s decision and update the invitation list.
  async function respond(id, accept) {
    setBusy(id);
    try {
      await workspaceRequest(`/roster-invitations/${id}/respond`, { method: 'POST', data: { accept } });
      setRows((old) => old.filter((item) => item.id !== id));
      notify(accept ? 'Team invitation accepted' : 'Team invitation declined');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="panel workflow-panel">
      <h2>Team invitations</h2>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {!rows ? (
        <p>{error ? 'Could not load team invitations.' : 'Loading team invitations…'}</p>
      ) : (
        !rows.length && <p>No team invitations waiting for a response.</p>
      )}
      {rows?.map((row) => (
        <article className="workflow-row" key={row.id}>
          <div>
            <h3>{row.team}</h3>
            <p>Invited by {row.owner}</p>
          </div>
          <div className="workflow-actions">
            <button
              className="secondary-button"
              disabled={busy !== null}
              onClick={() => respond(row.id, false)}
            >
              Decline
            </button>
            <button
              className="primary-button"
              disabled={busy !== null}
              onClick={() => respond(row.id, true)}
            >
              <Check size={15} /> Accept
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

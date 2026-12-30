import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { formatDate, requestOptions, requestStatuses } from './status';
import { ChevronRight } from 'lucide-react';

// Browse project requests and manage their status individually or in groups.
export function AdminRequests({ notify, openProject }) {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [bulk, setBulk] = useState({
    current_status: 'completed',
    from_date: '',
    through_date: '',
    action: 'delete',
  });

  // Refresh the request list after an administrative change.
  async function reload() {
    try {
      setRows(await workspaceRequest('/project-requests'));
      setError('');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    reload();
    const timer = setInterval(reload, 20000);
    return () => clearInterval(timer);
  }, []);
  const visible = rows.filter((row) => !filter || row.status === filter);
  const matching = rows.filter(
    (row) =>
      row.status === bulk.current_status &&
      bulk.from_date &&
      bulk.through_date &&
      row.status_changed_at?.slice(0, 10) >= bulk.from_date &&
      row.status_changed_at?.slice(0, 10) <= bulk.through_date,
  );

  // Update the status of one request.
  async function change(data) {
    if (
      data.action === 'delete' &&
      !window.confirm(
        data.request_id
          ? 'Delete this client request and its comments?'
          : 'Delete the requests and comments matching these filters?',
      )
    )
      return;
    setBusy(true);
    try {
      const result = await workspaceRequest('/admin/project-requests', { method: 'PATCH', data });
      await reload();
      notify(
        `${result.affected} request${result.affected === 1 ? '' : 's'} ${data.action === 'delete' ? 'deleted' : 'updated'}`,
      );
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  // Apply the selected status to all checked requests.
  const changeBulk = (key, value) => setBulk((current) => ({ ...current, [key]: value }));
  return (
    <>
      <div className="welcome-row">
        <div>
          <h1>Client requests</h1>
          <p className="lead">Review incoming requests and manage their status.</p>
        </div>
        <button className="secondary-button" onClick={reload}>
          Refresh
        </button>
      </div>
      <form
        className="panel workflow-panel"
        onSubmit={(event) => {
          event.preventDefault();
          change(bulk);
        }}
      >
        <h2>Bulk actions</h2>
        <p>Filter by the date a request entered its current status. Dates are inclusive and use UTC.</p>
        <div className="workflow-fields">
          <label>
            Current status
            <select
              value={bulk.current_status}
              onChange={(e) => changeBulk('current_status', e.target.value)}
            >
              {requestOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              type="date"
              required
              value={bulk.from_date}
              onChange={(e) => changeBulk('from_date', e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              required
              min={bulk.from_date}
              value={bulk.through_date}
              onChange={(e) => changeBulk('through_date', e.target.value)}
            />
          </label>
          <label>
            Action
            <select value={bulk.action} onChange={(e) => changeBulk('action', e.target.value)}>
              {requestOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  Mark {label.toLowerCase()}
                </option>
              ))}
              <option value="delete">Delete</option>
            </select>
          </label>
        </div>
        <div className="workflow-actions">
          <span>
            {matching.length} matching {matching.length === 1 ? 'request' : 'requests'}
          </span>
          <button className="primary-button" disabled={busy || !matching.length}>
            Apply to matching requests
          </button>
        </div>
        <div className="bulk-matching-requests" aria-live="polite">
          {matching.length ? (
            matching.map((row) => (
              <article key={row.id}>
                <div>
                  <strong>{row.name}</strong>
                  <span>{row.client_name}</span>
                </div>
                <small>
                  {requestStatuses[row.status]} since {formatDate(row.status_changed_at)}
                </small>
              </article>
            ))
          ) : (
            <p>
              {bulk.from_date && bulk.through_date
                ? 'No requests match this status and date range.'
                : 'Choose a date range to preview matching requests.'}
            </p>
          )}
        </div>
      </form>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <section className="panel workflow-panel">
        <div className="workflow-actions">
          <h2>Request history</h2>
          <label>
            Show{' '}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All statuses</option>
              {requestOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!visible.length && <p>{busy ? 'Loading requests…' : 'No requests match this filter.'}</p>}
        {visible.map((row) => (
          <article key={row.id} className="workflow-row">
            <div>
              <h3>{row.name}</h3>
              <p>
                {row.client_name}
                {row.requested_owner_name ? ` · ${row.requested_owner_name}` : ''}
              </p>
              <p>{row.description}</p>
              <small>Status changed {formatDate(row.status_changed_at)}</small>
              {!!row.comments?.length && (
                <details>
                  <summary>Request conversation</summary>
                  {row.comments.map((comment) => (
                    <p key={comment.id}>
                      <strong>{comment.sender_name}</strong> {comment.body}
                    </p>
                  ))}
                </details>
              )}
            </div>
            <div className="workflow-actions">
              {row.project_id && (
                <button className="secondary-button" onClick={() => openProject(row.project_id)}>
                  Open project <ChevronRight size={15} />
                </button>
              )}
              <select
                aria-label={`Status for ${row.name}`}
                value={row.status}
                disabled={busy}
                onChange={(e) => change({ request_id: row.id, action: e.target.value })}
              >
                {requestOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                className="decline-button"
                disabled={busy}
                onClick={() => change({ request_id: row.id, action: 'delete' })}
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

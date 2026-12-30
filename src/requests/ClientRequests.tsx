import EmptyState from '../components/EmptyState';
import { requestStatuses } from './status';
import { useState } from 'react';
import { BriefcaseBusiness, Check, Plus, Users } from 'lucide-react';

// Create, discuss, and track client project requests.
export function ClientRequests({
  projects,
  setProjects,
  setActiveProject,
  setModal,
  role,
  authUser,
  apiRequests = [],
  onRemoteComment,
  onRemoteAccept,
  notify,
}) {
  const localRows = projects.filter(
    (p) =>
      p.requestOnly &&
      (role !== 'Client' || !authUser || p.clientUserId === authUser.id) &&
      (!authUser || role !== 'Employee' || !p.requestedOwner || p.requestedOwner === authUser.name),
  );
  const remoteRows = apiRequests.map((r) => ({
    id: `api-${r.id}`,
    requestId: r.id,
    projectId: r.project_id,
    remote: true,
    name: r.name,
    description: r.description,
    client: r.client_name,
    requestedOwner: r.requested_owner_name,
    ownerSelection: r.requested_owner_id ? 'specific' : 'request',
    requestStatus: requestStatuses[r.status] || 'Open',
    requestComments: (r.comments || []).map((c) => ({ author: c.sender_name, text: c.body })),
    due: r.target_date || 'TBD',
  }));
  const rows = [...localRows, ...remoteRows];
  const [reply, setReply] = useState({});
  const isOwner = role === 'Employee' && (!authUser || authUser.tags?.includes('product_owner'));
  const canReply = isOwner || role === 'Client';
  // Take ownership of the selected client request.
  const accept = (id) => {
    const row = rows.find((x) => x.id === id);
    if (row?.remote) {
      onRemoteAccept?.(row.requestId);
      return;
    }
    setProjects((old) =>
      old.map((p) =>
        p.id === id
          ? {
              ...p,
              requestStatus: 'Owner selected',
              owner: p.requestedOwner || authUser?.name || 'Jordan Davis',
              health: 'Owner selected',
            }
          : p,
      ),
    );
    notify('You are now the product owner for this request');
  };
  // Send a comment and update the request discussion.
  const addReply = (id) => {
    const text = (reply[id] || '').trim();
    if (!canReply || !text) return;
    const row = rows.find((x) => x.id === id);
    if (row?.remote) {
      onRemoteComment?.(row.requestId, text);
      setReply((old) => ({ ...old, [id]: '' }));
      return;
    }
    setProjects((old) =>
      old.map((p) =>
        p.id === id
          ? {
              ...p,
              requestComments: [
                ...(p.requestComments || []),
                {
                  author: isOwner ? authUser?.name || 'Alex Lee' : p.client,
                  text,
                  at: new Date().toISOString(),
                },
              ],
            }
          : p,
      ),
    );
    setReply((old) => ({ ...old, [id]: '' }));
    notify('Reply added to the project request');
  };
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> CLIENT INTAKE
          </div>
          <h1>Project requests</h1>
          <p className="lead">
            Discuss the scope, follow the request status, and coordinate with your product owner.
          </p>
        </div>
        {role === 'Client' && (
          <button className="primary-button" onClick={() => setModal('project')}>
            <Plus size={16} /> New request
          </button>
        )}
      </div>
      <div className={`request-grid ${role === 'Client' ? 'client-request-grid' : ''}`}>
        {rows.map((p) => (
          <article className="panel request-card" key={p.id}>
            <div className="request-card-head">
              <span className="stage-badge">{p.requestStatus}</span>
              <small>
                {p.ownerSelection === 'specific'
                  ? `Requested ${p.requestedOwner}`
                  : 'Open to product owners'}
              </small>
            </div>
            <h2>{p.name}</h2>
            <p>{p.description}</p>
            <div className="request-meta">
              Client: {p.client} · target {p.due}
            </div>
            <div className="request-comments">
              {(p.requestComments || []).map((c, i) => (
                <p key={i}>
                  <b>{c.author}:</b> {c.text}
                </p>
              ))}
            </div>
            {canReply && (
              <div className="request-reply">
                <input
                  value={reply[p.id] || ''}
                  onChange={(e) => setReply((old) => ({ ...old, [p.id]: e.target.value }))}
                  placeholder={isOwner ? 'Reply to the client…' : 'Add a comment…'}
                />
                <button className="primary-button small-button" onClick={() => addReply(p.id)}>
                  Reply
                </button>
              </div>
            )}
            {isOwner && p.requestStatus === 'Open' && (
              <button className="secondary-button request-accept" onClick={() => accept(p.id)}>
                <Check size={15} /> Accept as product owner
              </button>
            )}
            {isOwner &&
              ['Owner selected', 'Taken'].includes(p.requestStatus) &&
              (!p.remote ||
                projects.some(
                  (project) =>
                    project.id === `api-project-${p.projectId}` &&
                    project.teamSetupStatus === 'Not started',
                )) && (
                <button
                  className="secondary-button request-accept"
                  onClick={() => {
                    setActiveProject(p.remote ? `api-project-${p.projectId}` : p.id);
                    setModal('teams');
                  }}
                >
                  <Users size={15} /> Continue to team setup
                </button>
              )}
          </article>
        ))}
        {!rows.length && (
          <EmptyState
            icon={BriefcaseBusiness}
            title="No project requests yet"
            text={
              role === 'Client'
                ? 'Submit a request to begin planning your project.'
                : 'New client requests will appear here.'
            }
          />
        )}
      </div>
    </>
  );
}

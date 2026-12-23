import EmptyState from '../components/EmptyState';
import { Check, FileText, Filter, FolderKanban, ShieldCheck, Users, X } from 'lucide-react';
import { AdminTeamApproval } from '../teams/AdminTeamApproval';
import { UserSearchPicker } from '../people/UserSearchPicker';

// Review project setup, contract, and cancellation requests.
export function Approvals({
  projects,
  projectTeams,
  markApproved,
  onApproved,
  notify,
  cancellationRequests = [],
  reviewCancellation,
  contracts = [],
  reviewContract,
  live = false,
}) {
  const pending = projects.filter((p) => p.teamSetupStatus === 'Pending admin approval');
  const contractReview = contracts.filter((c) =>
    ['pending_admin_review', 'amendment_requested'].includes(c.status),
  );
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot amber-dot" /> ADMIN CONTROL CENTER
          </div>
          <h1>Review & approvals</h1>
          <p className="lead">Make sure every project is set up for a healthy start.</p>
        </div>
        <button
          className="secondary-button"
          onClick={() => notify('Approval requests refresh from the server when you reload this page.')}
        >
          <Filter size={15} /> Review queues
        </button>
      </div>
      <div className="approval-summary">
        <div>
          <span>Pending review</span>
          <b>
            {String(pending.length + contractReview.length + cancellationRequests.length).padStart(
              2,
              '0',
            )}
          </b>
        </div>
        <div>
          <span>Awaiting client</span>
          <b>
            {String(contracts.filter((c) => c.status === 'approved_pending_signatures').length).padStart(
              2,
              '0',
            )}
          </b>
        </div>
        <div>
          <span>Approved projects</span>
          <b>
            {String(projects.filter((p) => p.teamSetupStatus === 'Approved').length).padStart(2, '0')}
          </b>
        </div>
        <div className="approval-summary-illustration">
          <ShieldCheck size={34} />
        </div>
      </div>
      <div className="approval-layout">
        <div className="panel approval-list">
          <div className="panel-heading">
            <div>
              <h2>
                Pending approvals{' '}
                <span className="count-bubble">
                  {pending.length + contractReview.length + cancellationRequests.length}
                </span>
              </h2>
              <p>Requests need admin review before the work begins.</p>
            </div>
          </div>
          {pending.map((p) =>
            live && p.serverId ? (
              <AdminTeamApproval
                key={p.id}
                project={p}
                picker={UserSearchPicker}
                notify={notify}
                onApproved={onApproved}
              />
            ) : (
              <div className="approval-card" key={p.id}>
                <div className="approval-card-icon">
                  <FolderKanban size={18} />
                </div>
                <div className="approval-card-content">
                  <div className="approval-type">TEAM SETUP REQUEST</div>
                  <h3>{p.name}</h3>
                  <p>
                    {p.owner} proposed teams for {p.client}.
                  </p>
                  <div className="approval-chips">
                    {(projectTeams[p.id] || projectTeams[p.serverId] || []).map((t) => (
                      <span key={t.id || t.name}>
                        <Users size={13} /> {t.name} · {t.members?.length || 0} members ·{' '}
                        {t.reviewStatus || t.review_status || 'pending'}
                      </span>
                    ))}
                    <span>
                      <FileText size={13} /> Contract required before kickoff
                    </span>
                  </div>
                </div>
                <div className="approval-card-actions">
                  <button
                    className="review-button"
                    onClick={() =>
                      notify('Review the project plan and team proposals above before approval.')
                    }
                  >
                    Review request
                  </button>
                  <button className="accept-button" onClick={() => markApproved(p.id)}>
                    <Check size={14} /> Approve
                  </button>
                </div>
              </div>
            ),
          )}
          {contractReview.map((contract) => (
            <div className="approval-card" key={`contract-${contract.id}`}>
              <div className="approval-card-icon contract-approval">
                <FileText size={18} />
              </div>
              <div className="approval-card-content">
                <div className="approval-type">
                  CONTRACT REVIEW · {contract.status.replaceAll('_', ' ').toUpperCase()}
                </div>
                <h3>
                  {contract.project_name} · {contract.filename}
                </h3>
                <p>Version {contract.version} needs administrator review.</p>
              </div>
              <div className="approval-card-actions">
                <button
                  className="review-button"
                  onClick={() =>
                    notify(
                      `Contract version ${contract.version} · ${contract.status.replaceAll('_', ' ')}`,
                    )
                  }
                >
                  Review request
                </button>
                <button className="accept-button" onClick={() => reviewContract(contract.id, true)}>
                  <Check size={14} /> Approve
                </button>
                <button className="decline-button" onClick={() => reviewContract(contract.id, false)}>
                  Request changes
                </button>
              </div>
            </div>
          ))}
          {cancellationRequests.map((request) => {
            const project = projects.find((item) => item.serverId === request.project_id);
            return (
              <div className="approval-card" key={`cancel-${request.id}`}>
                <div className="approval-card-icon contract-approval">
                  <X size={18} />
                </div>
                <div className="approval-card-content">
                  <div className="approval-type">CANCELLATION REQUEST</div>
                  <h3>{project?.name || `Project #${request.project_id}`}</h3>
                  <p>{request.reason}</p>
                </div>
                <div className="approval-card-actions">
                  <button
                    className="decline-button"
                    onClick={() => reviewCancellation(request.id, false)}
                  >
                    Keep project
                  </button>
                  <button className="accept-button" onClick={() => reviewCancellation(request.id, true)}>
                    <Check size={14} /> Approve cancellation
                  </button>
                </div>
              </div>
            );
          })}
          {live && !pending.length && !contractReview.length && !cancellationRequests.length && (
            <EmptyState
              icon={Check}
              title="No pending approvals"
              text="Project setups, contracts, and cancellation requests are all up to date."
            />
          )}
          {!live && (
            <div className="approval-card">
              <div className="approval-card-icon">
                <FolderKanban size={18} />
              </div>
              <div className="approval-card-content">
                <div className="approval-type">PREVIEW DATA</div>
                <h3>Sample projects are shown in preview mode</h3>
                <p>
                  Sign in as an administrator to review live project setups, contracts, and cancellation
                  requests.
                </p>
              </div>
            </div>
          )}
        </div>
        <div className="panel approval-guide">
          <div className="guide-icon">
            <ShieldCheck size={20} />
          </div>
          <h3>Before you approve</h3>
          <p>Check team ownership, scrum master assignments, contract status, and delivery scope.</p>
          <ul>
            <li>
              <Check size={14} /> Every team has a scrum master
            </li>
            <li>
              <Check size={14} /> Contract is ready to sign
            </li>
            <li>
              <Check size={14} /> Client and owner are assigned
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}

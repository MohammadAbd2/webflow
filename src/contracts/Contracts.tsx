import EmptyState from '../components/EmptyState';
import { useEffect, useState } from 'react';
import { ArrowLeft, FileText, Filter, LockKeyhole, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { workspaceRequest } from '../api/workspaceRequest';
import { contractDisplayStatus } from './contractStatus';

// Display project contracts and their review or signature actions.
export function Contracts({
  projects,
  contracts = [],
  activeProjectId,
  setActiveProject,
  setContractProjectId,
  onBackToProject,
  onContractUpdated,
  setModal,
  notify,
  openContract,
  role = 'Admin',
  authUser,
  live = false,
  reviewContract,
  signContract,
  requestAmendment,
}) {
  const [reviewOnly, setReviewOnly] = useState(false);
  const [localContracts, setLocalContracts] = useState(contracts);
  const [signatureDrafts, setSignatureDrafts] = useState({});
  const [removed, setRemoved] = useState([]);
  const filtered = localContracts.filter(
    (contract) =>
      !removed.includes(contract.id) &&
      (!reviewOnly ||
        ['pending_admin_review', 'amendment_requested', 'changes_requested'].includes(contract.status)),
  );
  const projectContracts =
    live && activeProjectId != null
      ? filtered.filter((contract) => String(contract.project_id) === String(activeProjectId))
      : filtered;
  const selectedProject =
    activeProjectId == null
      ? undefined
      : projects.find((project) => String(project.serverId) === String(activeProjectId));

  // Identify contract versions awaiting a review or amendment.
  const pending = (status) =>
    ['pending_admin_review', 'amendment_requested', 'changes_requested'].includes(status);
  const canUploadContract =
    role === 'Admin' ||
    (role === 'Client' && projects.length > 0) ||
    (role === 'Employee' && projects.some((project) => String(project.ownerUserId) === String(authUser?.id)));
  useEffect(() => {
    if (!live || role !== 'Admin') {
      setLocalContracts(contracts);
      setSignatureDrafts(
        Object.fromEntries(
          contracts.map((contract) => [
            contract.id,
            (contract.signatures || []).map((signature) => signature.user_id),
          ]),
        ),
      );
      return;
    }
    let active = true;
    Promise.all(
      projects
        .filter((project) => project.serverId)
        .map(async (project) => {
          const rows = await workspaceRequest(`/projects/${project.serverId}/contracts`);
          return rows.map((contract) => ({
            ...contract,
            project_id: project.serverId,
            project_name: project.name,
            project_client_id: project.clientUserId,
            project_client_name: project.client,
            project_owner_id: project.ownerUserId,
            project_owner_name: project.owner,
          }));
        }),
    )
      .then((groups) => {
        if (!active) return;
        const rows = groups.flat();
        setLocalContracts(rows);
        setSignatureDrafts(
          Object.fromEntries(
            rows.map((contract) => [
              contract.id,
              (contract.signatures || []).map((signature) => signature.user_id),
            ]),
          ),
        );
        setRemoved([]);
      })
      .catch((error) => {
        if (active) notify(error.message);
      });
    return () => {
      active = false;
    };
  }, [contracts, live, projects, role, notify]);

  // Save the selected signing parties and update the displayed contract status.
  async function saveSignatures(contract) {
    const signedBy = [];
    if (signatureDrafts[contract.id]?.includes(contract.project_client_id)) signedBy.push('client');
    if (signatureDrafts[contract.id]?.includes(contract.project_owner_id)) signedBy.push('owner');
    try {
      const result = await workspaceRequest(`/admin/contracts/${contract.id}/signatures`, {
        method: 'PATCH',
        data: { signed_by: signedBy },
      });
      setSignatureDrafts((old) => ({
        ...old,
        [contract.id]: result.signatures.map((signature) => signature.user_id),
      }));
      setLocalContracts((old) =>
        old.map((item) =>
          item.id === contract.id
            ? { ...item, status: result.status, signatures: result.signatures }
            : item,
        ),
      );
      onContractUpdated?.({ id: contract.id, status: result.status, signatures: result.signatures });
      notify('Contract signatures updated by admin');
    } catch (error) {
      notify(error.message);
    }
  }

  // Confirm deletion before removing the contract version from the list.
  async function removeContract(contract) {
    if (
      !window.confirm(
        `Delete contract version ${contract.version} for ${contract.project_name}? This cannot be undone.`,
      )
    )
      return;
    try {
      const result = await workspaceRequest(`/admin/contracts/${contract.id}`, { method: 'DELETE' });
      setRemoved((old) => [...old, result.id]);
      notify('Contract deleted');
    } catch (error) {
      notify(error.message);
    }
  }

  // Add or remove a signing party in the local draft.
  function toggleSignature(contract, partyId, checked) {
    setSignatureDrafts((old) => {
      const current = old[contract.id] || [];
      const next = checked
        ? [...new Set([...current, partyId])]
        : current.filter((id) => id !== partyId);
      return { ...old, [contract.id]: next };
    });
  }
  return (
    <>
      <div className="welcome-row">
        <div>
          {selectedProject && onBackToProject && (
            <button type="button" className="text-button contract-back-button" onClick={onBackToProject}>
              <ArrowLeft size={15} /> Back to {selectedProject.name}
            </button>
          )}
          <div className="eyebrow">
            <span className="eyebrow-dot" /> PROJECT PAPERWORK
          </div>
          <h1>Contracts</h1>
          <p className="lead">Every project has its own agreement and signature trail.</p>
        </div>
        {canUploadContract && (
          <button className="primary-button" onClick={() => setModal('contract')}>
            <Plus size={16} /> {role === 'Employee' ? 'Send project contract' : role === 'Client' ? 'Upload optional contract' : 'Upload contract'}
          </button>
        )}
      </div>
      <div className="contract-callout">
        <span>
          <LockKeyhole size={17} />
        </span>
        <div>
          <b>The product owner’s agreement must be approved for signatures and signed by both parties before work begins.</b>
          <p>
            A client may upload a proposed PDF, but it does not replace the owner’s agreement. An
            administrator approves the owner agreement for signatures; work unlocks after the client and
            product owner have both signed.
          </p>
        </div>
      </div>
      <div className="panel contract-list">
        <div className="panel-heading">
          <div>
            <h2>Project contracts</h2>
            <p>
              {selectedProject
                ? `Agreements for ${selectedProject.name}, visible to the client, project owner, and assigned team.`
                : 'Visible to the client, project owner, and assigned team.'}
            </p>
          </div>
          <div className="contract-list-actions">
            {live && projects.length > 1 && (
              <select
                aria-label="Select project contracts"
                value={activeProjectId ?? ''}
                onChange={(event) => {
                  if (!event.target.value) {
                    setContractProjectId(null);
                    return;
                  }
                  const selected = projects.find(
                    (project) => String(project.serverId) === event.target.value,
                  );
                  if (selected) {
                    setActiveProject(selected.id);
                    setContractProjectId(selected.serverId);
                  }
                }}
              >
                <option value="">All projects</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.serverId}>
                    {project.name}
                  </option>
                ))}
              </select>
            )}
            <button
              className="secondary-button"
              aria-pressed={reviewOnly}
              onClick={() => setReviewOnly(!reviewOnly)}
            >
              <Filter size={15} />
              {reviewOnly ? 'Review only' : 'All status'}
            </button>
          </div>
        </div>
        {projectContracts.map((contract) => {
          const signed = signatureDrafts[contract.id] || [];
          const displayStatus = contractDisplayStatus(contract);
          const signatureCount = contract.signatures?.length || 0;
          const submittedBy =
            contract.uploaded_by === contract.project_owner_id
              ? 'Product owner agreement'
              : contract.uploaded_by === contract.project_client_id
                ? 'Client proposal'
                : 'Admin submission';
          const isOwnerAgreement =
            String(contract.uploaded_by) === String(contract.project_owner_id);
          const canApproveForSignatures =
            role === 'Admin' &&
            (pending(contract.status) || (contract.status === 'unsigned' && isOwnerAgreement));
          const canSign =
            (authUser?.role === 'client' && authUser.id === contract.project_client_id) ||
            (authUser?.role === 'employee' && authUser.id === contract.project_owner_id);
          const hasBothSignatures = [contract.project_client_id, contract.project_owner_id].every(
            (partyId) =>
              contract.signatures?.some((signature) => String(signature.user_id) === String(partyId)),
          );
          const canFinalizeApproval =
            role === 'Admin' &&
            ['signed', 'approved_pending_signatures'].includes(contract.status) &&
            isOwnerAgreement &&
            hasBothSignatures;
          const showFinalApproval =
            role === 'Admin' && isOwnerAgreement && contract.status !== 'approved';
          const finalApprovalGuidance = ['signed', 'approved_pending_signatures'].includes(contract.status)
            ? 'Both the client and product owner must sign before final approval.'
            : 'Approve for signatures first, then collect both signatures.';
          return (
            <article className="contract-row" key={`contract-${contract.id}`}>
              <span className="file-icon pdf">
                <FileText size={19} />
              </span>
              <span className="contract-title">
                <b>
                  {contract.project_name || `Project #${contract.project_id}`} · {contract.filename} · v
                  {contract.version}
                </b>
                <small>
                  {submittedBy} · Uploaded{' '}
                  {contract.created_at ? new Date(contract.created_at).toLocaleDateString() : '—'} ·{' '}
                  {contract.signatures?.length || 0} signatures
                </small>
              </span>
              <span
                className={`contract-status ${['signed', 'approved'].includes(displayStatus) ? 'signed' : contract.status === 'approved_pending_signatures' ? 'signatures' : 'review'}`}
              >
                <i />
                {displayStatus.replaceAll('_', ' ')}
              </span>
              <span className="contract-parties">
                PDF · {signatureCount === 0 ? 'unsigned' : `${signatureCount} signed`}
              </span>
              <button
                className="secondary-button compact-button"
                onClick={() => openContract(contract.id)}
              >
                View PDF
              </button>
              {canApproveForSignatures && (
                <>
                  <button className="accept-button" onClick={() => reviewContract(contract.id, true)}>
                    Approve for signatures
                  </button>
                  <button className="decline-button" onClick={() => reviewContract(contract.id, false)}>
                    Request changes
                  </button>
                </>
              )}
              {role === 'Admin' && (
                <div className="contract-admin-signatures">
                  <label>
                    <input
                      type="checkbox"
                      checked={signed.includes(contract.project_client_id)}
                      onChange={(event) =>
                        toggleSignature(contract, contract.project_client_id, event.target.checked)
                      }
                    />{' '}
                    Client · {contract.project_client_name || `#${contract.project_client_id}`}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={signed.includes(contract.project_owner_id)}
                      onChange={(event) =>
                        toggleSignature(contract, contract.project_owner_id, event.target.checked)
                      }
                    />{' '}
                    Product owner · {contract.project_owner_name || `#${contract.project_owner_id}`}
                  </label>
                  <button
                    className="secondary-button small-button"
                    onClick={() => saveSignatures(contract)}
                  >
                    Save signatures
                  </button>
                  {showFinalApproval && (
                    <>
                      <button
                        className="accept-button small-button"
                        disabled={!canFinalizeApproval}
                        aria-describedby={!canFinalizeApproval ? `contract-approval-help-${contract.id}` : undefined}
                        onClick={() => reviewContract(contract.id, true)}
                      >
                        Approve contract
                      </button>
                      {!canFinalizeApproval && (
                        <small className="contract-approval-guidance" id={`contract-approval-help-${contract.id}`}>
                          {finalApprovalGuidance}
                        </small>
                      )}
                    </>
                  )}
                  <button
                    className="decline-button small-button"
                    onClick={() => removeContract(contract)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
              {role !== 'Admin' &&
                contract.status === 'approved_pending_signatures' &&
                canSign &&
                !contract.signatures?.some((signature) => signature.user_id === authUser?.id) && (
                  <button className="accept-button" onClick={() => signContract(contract.id)}>
                    Sign
                  </button>
                )}
              {role !== 'Admin' && contract.status === 'signed' && canSign && (
                <button
                  className="secondary-button compact-button"
                  onClick={() => requestAmendment(contract.id)}
                >
                  Request amendment
                </button>
              )}
            </article>
          );
        })}
        {!projectContracts.length &&
          (live ? (
            <EmptyState
              icon={FileText}
              title={selectedProject ? 'No contracts for this project yet' : 'No contracts found'}
              text={selectedProject
                ? 'A client proposal is optional. The product owner must send an agreement, an administrator must approve it for signatures, and both parties must sign before work can start.'
                : 'Uploaded agreements for your projects will appear here.'}
            />
          ) : (
            projects.map((project) => (
              <div className="contract-row" key={project.id}>
                <span className="file-icon">
                  <FileText size={19} />
                </span>
                <span className="contract-title">
                  <b>{project.name} · Sample project</b>
                  <small>Preview data · sign in to see stored contracts</small>
                </span>
                <span className="contract-status review">
                  <i />
                  Preview only
                </span>
              </div>
            ))
          ))}
      </div>
      <div className="contract-footnote">
        <ShieldCheck size={15} /> Contract versions, review status, and signatures are synchronized with
        the server.
      </div>
    </>
  );
}

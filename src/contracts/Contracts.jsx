import EmptyState from '../components/EmptyState';
import { useEffect, useState } from 'react';
import { FileText, Filter, LockKeyhole, Plus, ShieldCheck, Trash2 } from 'lucide-react';

// Display project contracts and their review or signature actions.
export function Contracts({
  projects,
  contracts = [],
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

  // Identify contract versions awaiting a review or amendment.
  const pending = (status) => status === 'pending_admin_review' || status === 'amendment_requested';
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
    const token = localStorage.getItem('stride_token');
    Promise.all(
      projects
        .filter((project) => project.serverId)
        .map(async (project) => {
          const response = await fetch(`/api/projects/${project.serverId}/contracts`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const rows = await response.json();
          if (!response.ok)
            throw new Error(rows.detail || `Could not load contracts for ${project.name}`);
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
  }, [contracts, live, projects, role]);

  // Save the selected signing parties and update the displayed contract status.
  async function saveSignatures(contract) {
    const signedBy = [];
    if (signatureDrafts[contract.id]?.includes(contract.project_client_id)) signedBy.push('client');
    if (signatureDrafts[contract.id]?.includes(contract.project_owner_id)) signedBy.push('owner');
    try {
      const response = await fetch(`/api/admin/contracts/${contract.id}/signatures`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ signed_by: signedBy }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not update contract signatures');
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
      const response = await fetch(`/api/admin/contracts/${contract.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('stride_token')}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not delete contract');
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
          <div className="eyebrow">
            <span className="eyebrow-dot" /> PROJECT PAPERWORK
          </div>
          <h1>Contracts</h1>
          <p className="lead">One shared place for the scope, signatures, and change requests.</p>
        </div>
        <button className="primary-button" onClick={() => setModal('contract')}>
          <Plus size={16} /> Upload contract
        </button>
      </div>
      <div className="contract-callout">
        <span>
          <LockKeyhole size={17} />
        </span>
        <div>
          <b>Every project needs an approved contract before work begins.</b>
          <p>
            Clients and employees can propose edits. An admin reviews all changes before the contract
            updates.
          </p>
        </div>
      </div>
      <div className="panel contract-list">
        <div className="panel-heading">
          <div>
            <h2>Project contracts</h2>
            <p>Visible to the client, project owner, and assigned team.</p>
          </div>
          <button
            className="secondary-button"
            aria-pressed={reviewOnly}
            onClick={() => setReviewOnly(!reviewOnly)}
          >
            <Filter size={15} />
            {reviewOnly ? 'Review only' : 'All status'}
          </button>
        </div>
        {filtered.map((contract) => {
          const signed = signatureDrafts[contract.id] || [];
          const canSign =
            (authUser?.role === 'client' && authUser.id === contract.project_client_id) ||
            (authUser?.role === 'employee' && authUser.id === contract.project_owner_id);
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
                  Uploaded{' '}
                  {contract.created_at ? new Date(contract.created_at).toLocaleDateString() : '—'} ·{' '}
                  {contract.signatures?.length || 0} signatures
                </small>
              </span>
              <span
                className={`contract-status ${contract.status === 'signed' ? 'signed' : contract.status === 'approved_pending_signatures' ? 'signatures' : 'review'}`}
              >
                <i />
                {contract.status.replaceAll('_', ' ')}
              </span>
              <span className="contract-parties">PDF · {contract.signatures?.length || 0} signed</span>
              <button
                className="secondary-button compact-button"
                onClick={() => openContract(contract.id)}
              >
                View PDF
              </button>
              {role === 'Admin' && pending(contract.status) && (
                <>
                  <button className="accept-button" onClick={() => reviewContract(contract.id, true)}>
                    Approve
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
        {!filtered.length &&
          (live ? (
            <EmptyState
              icon={FileText}
              title="No contracts found"
              text="Uploaded agreements for your projects will appear here."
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

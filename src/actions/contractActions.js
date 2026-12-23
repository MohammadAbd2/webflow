// Connect contract decisions and uploads to the shared workspace records.
export function contractActions({
  setContractFiles,
  notify,
  authUser,
  setCancellationRequests,
  setProjects,
  cancellationRequests,
  projects,
  setModal,
}) {
  // Submit the administrator’s decision for a contract version.
  const reviewContract = async (contractId, approved) => {
    const token = localStorage.getItem('stride_token');
    try {
      const response = await fetch(`/api/admin/contracts/${contractId}/review`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not review contract');
      setContractFiles((old) =>
        old.map((contract) =>
          contract.id === contractId ? { ...contract, status: result.status } : contract,
        ),
      );
      notify(approved ? 'Contract approved for signatures' : 'Contract changes requested');
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
    }
  };

  // Record the current user’s signature and refresh the contract.
  const signContract = async (contractId) => {
    const token = localStorage.getItem('stride_token');
    try {
      const response = await fetch(`/api/contracts/${contractId}/sign`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not sign contract');
      setContractFiles((old) =>
        old.map((contract) =>
          contract.id === contractId
            ? {
                ...contract,
                status: result.status,
                signatures: [...(contract.signatures || []), { user_id: authUser.id }],
              }
            : contract,
        ),
      );
      notify(
        result.status === 'signed' ? 'Contract signed by all parties' : 'Your signature was recorded',
      );
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
    }
  };

  // Send the contract back for changes.
  const requestAmendment = async (contractId) => {
    const token = localStorage.getItem('stride_token');
    try {
      const response = await fetch(`/api/contracts/${contractId}/request-amendment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not request an amendment');
      setContractFiles((old) =>
        old.map((contract) =>
          contract.id === contractId ? { ...contract, status: result.status } : contract,
        ),
      );
      notify('Amendment request sent for admin review');
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
    }
  };

  // Apply the administrator’s decision to a project cancellation request.
  const reviewCancellation = async (requestId, approved) => {
    const token = localStorage.getItem('stride_token');
    try {
      const response = await fetch(
        `/api/admin/cancellation-requests/${requestId}?approved=${approved}`,
        { method: 'PATCH', headers: { Authorization: `Bearer ${token}` } },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not review cancellation request');
      setCancellationRequests((old) => old.filter((request) => request.id !== requestId));
      setProjects((old) =>
        old.map((project) =>
          project.serverId === cancellationRequests.find((item) => item.id === requestId)?.project_id
            ? { ...project, cancellationStatus: result.status }
            : project,
        ),
      );
      notify(approved ? 'Project cancellation approved' : 'Project cancellation declined');
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
    }
  };

  // Upload a contract file for the selected project.
  const uploadContract = async (file, projectId) => {
    const token = localStorage.getItem('stride_token');
    if (!token) {
      notify('Sign in to upload a contract to a project');
      return false;
    }
    const body = new FormData();
    body.append('file', file);
    try {
      const response = await fetch(`/api/projects/${projectId}/contracts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Contract upload failed');
      const target = projects.find((p) => p.serverId === projectId);
      setContractFiles((old) => [
        {
          ...data,
          project_id: projectId,
          project_name: target?.name,
          project_owner_id: target?.ownerUserId,
        },
        ...old,
      ]);
      setProjects((old) =>
        old.map((p) =>
          p.serverId === projectId ? { ...p, contract: `Version ${data.version} · Admin review` } : p,
        ),
      );
      setModal('');
      notify('PDF uploaded · sent to admin for review');
      return true;
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
      return false;
    }
  };
  // Open the protected PDF in a separate browser tab.
  const openContract = async (id) => {
    const token = localStorage.getItem('stride_token');
    if (!token) {
      notify('Sign in to open this contract');
      return;
    }
    try {
      const response = await fetch(`/api/contracts/${id}/file`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Contract preview is unavailable');
      const blob = await response.blob();
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    } catch (error) {
      notify(error.message);
    }
  };
  return {
    openContract,
    reviewContract,
    signContract,
    requestAmendment,
    reviewCancellation,
    uploadContract,
  };
}

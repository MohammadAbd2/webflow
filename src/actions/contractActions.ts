import { readApiResponse, responseErrorMessage } from '../api/readApiResponse.ts';
import { workspaceRequest } from '../api/workspaceRequest.ts';

// Connect contract decisions and uploads to the shared workspace records.
export function contractActions({
  setContractFiles,
  notify,
  setCancellationRequests,
  setProjects,
  cancellationRequests,
  projects,
  setModal,
}) {
  // Submit the administrator’s decision for a contract version.
  const reviewContract = async (contractId, approved) => {
    try {
      const result = await workspaceRequest(`/admin/contracts/${contractId}/review`, {
        method: 'PATCH',
        data: { approved },
      });
      setContractFiles((old) =>
        old.map((contract) =>
          contract.id === contractId ? { ...contract, status: result.status } : contract,
        ),
      );
      notify(
        result.status === 'approved'
          ? 'Signed project contract approved'
          : approved
            ? 'Contract approved for signatures'
            : 'Contract changes requested',
      );
    } catch (error) {
      notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
    }
  };

  // Record the current user’s signature and refresh the contract.
  const signContract = async (contractId) => {
    try {
      const result = await workspaceRequest(`/contracts/${contractId}/sign`, {
        method: 'POST',
      });
      setContractFiles((old) =>
        old.map((contract) =>
          contract.id === contractId
            ? {
                ...contract,
                status: result.status,
                signatures: result.signatures,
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
    try {
      const result = await workspaceRequest(`/contracts/${contractId}/request-amendment`, {
        method: 'POST',
      });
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
    try {
      const result = await workspaceRequest(
        `/admin/cancellation-requests/${requestId}?approved=${approved}`,
        { method: 'PATCH' },
      );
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
      const data = await workspaceRequest(`/projects/${projectId}/contracts`, {
        method: 'POST',
        body,
      });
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
      notify('PDF submitted for admin review · work starts after both parties sign and an admin approves the owner agreement');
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
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      notify('Allow pop-ups to open this contract');
      return;
    }
    previewWindow.opener = null;
    try {
      const response = await fetch(`/api/contracts/${id}/file`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = await readApiResponse(response);
        throw new Error(responseErrorMessage(response, data, 'Contract preview is unavailable'));
      }
      const blob = await response.blob();
      const fileUrl = URL.createObjectURL(blob);
      previewWindow.addEventListener('load', () => URL.revokeObjectURL(fileUrl), { once: true });
      previewWindow.location.href = fileUrl;
    } catch (error) {
      previewWindow.close();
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

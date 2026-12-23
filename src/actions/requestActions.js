import { defaultProjectSteps } from '../data/projectSteps';

// Manage the handoff from a client request to a project.
export function requestActions({
  setApiRequests,
  authUser,
  createProject,
  notify,
  setModal,
  switchView,
  setApiProjects,
  setProjects,
  setProjectTeams,
  setActiveProject,
}) {
  // Submit the client’s brief and update the request list.
  const postProjectRequest = async (data) => {
    const token = localStorage.getItem('stride_token');
    if (!token || authUser?.role !== 'client') {
      createProject({ ...data, requestOnly: true });
      return;
    }
    if (data.ownerSelection === 'specific' && !data.requestedOwnerId) {
      notify('Search and select a product owner first.');
      return;
    }
    const body = {
      name: data.name,
      description: data.description || '',
      requested_owner_id: data.ownerSelection === 'specific' ? Number(data.requestedOwnerId) : null,
      target_date: data.due || null,
      steps: data.steps || [],
      message: data.requestComment || '',
    };
    try {
      const response = await fetch('/api/project-requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not post project request');
      setApiRequests((old) => [result, ...old.filter((x) => x.id !== result.id)]);
      setModal('');
      switchView('Client requests');
      notify('Project request posted to product owners');
    } catch (error) {
      notify(
        error.message === 'Failed to fetch'
          ? 'Cannot reach the API. Check that Docker is running.'
          : error.message,
      );
    }
  };

  // Save a reply to an existing project request.
  const addRemoteRequestComment = async (requestId, body) => {
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    try {
      const response = await fetch(`/api/project-requests/${requestId}/comments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Could not post reply');
      setApiRequests((old) =>
        old.map((r) => (r.id === requestId ? { ...r, comments: [...(r.comments || []), data] } : r)),
      );
      notify('Reply sent to the project request');
    } catch (error) {
      notify(error.message);
    }
  };

  // Claim a request and open the resulting project for setup.
  const acceptRemoteRequest = async (requestId) => {
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    try {
      const response = await fetch(`/api/project-requests/${requestId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Could not accept request');
      const r = data.request,
        pr = data.project;
      setApiRequests((old) => old.map((x) => (x.id === requestId ? r : x)));
      setApiProjects((old) => [
        { ...pr, steps: r.steps?.length ? r.steps : defaultProjectSteps },
        ...old.filter((item) => item.id !== pr.id),
      ]);
      const normalized = {
        id: `api-project-${pr.id}`,
        serverId: pr.id,
        name: pr.name,
        client: r.client_name,
        description: pr.description,
        owner: authUser.name,
        progress: pr.progress || 0,
        stage: pr.stage || 'Planning',
        steps: r.steps?.length ? r.steps : defaultProjectSteps,
        due: r.target_date || 'TBD',
        health: 'Owner selected',
        teams: [],
        teamSetupStatus: 'Not started',
        color: 'violet',
        contract: 'Draft',
        requestOnly: false,
      };
      setProjects((old) => [normalized, ...old.filter((x) => x.id !== normalized.id)]);
      setProjectTeams((old) => ({ ...old, [`api-project-${pr.id}`]: [] }));
      setActiveProject(`api-project-${pr.id}`);
      notify('Request accepted · prepare its delivery plan');
    } catch (error) {
      notify(error.message);
    }
  };
  return { postProjectRequest, addRemoteRequestComment, acceptRemoteRequest };
}

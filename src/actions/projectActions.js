import { defaultProjectSteps } from '../data/projectSteps';

// Connect project setup and lifecycle changes to the workspace lists.
export function projectActions({
  authUser,
  notify,
  setApiProjects,
  setActiveProject,
  setModal,
  switchView,
  setProjects,
  setProjectTeams,
  projects,
}) {
  // Create the project and prepare its initial teams and delivery steps.
  const createProject = async (data) => {
    const token = localStorage.getItem('stride_token');
    if (authUser && token && !data.requestOnly) {
      const clientId = Number(data.clientId),
        ownerId = Number(data.ownerId || authUser.id);
      if (!clientId || !ownerId) {
        notify('Choose a client and project owner before continuing');
        return;
      }
      try {
        const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
        const response = await fetch('/api/projects', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: data.name,
            description: data.description || '',
            client_id: clientId,
            owner_id: ownerId,
            target_date: data.due || null,
            steps: data.steps || [],
          }),
        });
        const row = await response.json();
        if (!response.ok) throw new Error(row.detail || 'Could not create project');
        const teamResponse = await fetch(`/api/projects/${row.id}/teams/batch`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            teams: (data.teams || []).map((team) => ({
              name: team.name,
              discipline: team.name,
              scrum_master_id: Number(team.scrumMasterId),
              member_ids: team.members.map(Number),
              roster_team_ids: team.rosterIds || [],
            })),
          }),
        });
        const teamRows = await teamResponse.json();
        if (!teamResponse.ok) {
          setApiProjects((old) => [
            { ...row, steps: data.steps || defaultProjectSteps },
            ...old.filter((item) => item.id !== row.id),
          ]);
          setActiveProject(`api-project-${row.id}`);
          setModal('');
          switchView('Project workspace');
          throw new Error(
            teamRows.detail || 'Project created. Open Select project teams to retry the proposal.',
          );
        }
        const project = {
          id: `api-project-${row.id}`,
          serverId: row.id,
          name: row.name,
          client: data.client || `Client #${clientId}`,
          description: row.description || '',
          owner: data.owner || `Owner #${ownerId}`,
          ownerUserId: ownerId,
          progress: row.progress || 0,
          stage: row.stage || data.steps?.[0]?.name || 'Planning',
          steps: data.steps || defaultProjectSteps,
          due: row.target_date || 'TBD',
          health: 'Pending approval',
          teamSetupStatus: 'Pending admin approval',
          teams: (data.teams || []).map((team) => team.name),
          color: 'violet',
          contract: 'Draft',
        };
        setProjects((old) => [project, ...old.filter((item) => item.id !== project.id)]);
        setProjectTeams((old) => ({
          ...old,
          [project.id]: teamRows.map((team, index) => ({
            ...data.teams[index],
            id: team.id,
            scrumMasterId: team.scrum_master_id,
            reviewStatus: team.review_status,
          })),
        }));
        setApiProjects((old) => [row, ...old.filter((item) => item.id !== row.id)]);
        setActiveProject(project.id);
        setModal('');
        switchView('Team review');
        notify('Project and team proposal submitted for review');
        return;
      } catch (error) {
        notify(
          error.message === 'Failed to fetch'
            ? 'Cannot reach the API. Check that Docker is running.'
            : error.message,
        );
        return;
      }
    }
    const id = Date.now();
    const projectSteps = data.steps?.length ? data.steps : defaultProjectSteps;
    const teams = data.teams || [];
    const p = {
      id,
      clientUserId: authUser?.id || null,
      name: data.name,
      client: data.client || authUser?.organization_name || authUser?.name || 'Client',
      description: data.description || 'A new client project.',
      owner: data.requestOnly ? 'Unassigned' : data.owner || 'Jordan Davis',
      progress: 0,
      stage: projectSteps[0]?.name || 'Planning',
      steps: projectSteps,
      due: data.due || 'TBD',
      health: data.requestOnly ? 'Awaiting product owner' : 'Pending approval',
      requestOnly: !!data.requestOnly,
      requestStatus: data.requestOnly ? 'Open' : undefined,
      ownerSelection: data.ownerSelection,
      requestedOwner: data.requestedOwner,
      requestComments: data.requestComment
        ? [{ author: data.client || 'Client', text: data.requestComment, at: new Date().toISOString() }]
        : [],
      teams: teams.map((t) => t.name),
      teamSetupStatus: data.requestOnly ? 'Not started' : 'Pending admin approval',
      color: 'violet',
      contract: 'Draft',
    };
    setProjects((old) => [p, ...old]);
    setProjectTeams((old) => ({ ...old, [id]: teams }));
    setActiveProject(id);
    setModal('');
    if (data.requestOnly) {
      switchView('Client requests');
      notify('Your project request is visible to product owners');
    } else {
      switchView('Approvals');
      notify('Team setup submitted to the admin');
    }
  };

  // Validate and save the project’s delivery stages.
  const updateProjectSteps = async (id, steps) => {
    if (!steps.length) {
      notify('A project needs at least one delivery step');
      return;
    }
    const target = projects.find((p) => p.id === id);
    if (target?.serverId) {
      const token = localStorage.getItem('stride_token');
      try {
        const response = await fetch(`/api/projects/${target.serverId}/steps`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(
            steps.map((step) => ({ name: step.name, description: step.description || '' })),
          ),
        });
        const rows = await response.json();
        if (!response.ok) throw new Error(rows.detail || 'Could not save delivery steps');
        const saved = rows.map((row) => ({
          name: row.name,
          description: row.description,
          progress: row.progress,
        }));
        setProjects((old) =>
          old.map((p) =>
            p.id === id
              ? {
                  ...p,
                  steps: saved,
                  stage: rows.find((row) => row.progress < 100)?.name || rows.at(-1)?.name || p.stage,
                }
              : p,
          ),
        );
        setModal('');
        notify('Project delivery steps saved');
        return;
      } catch (error) {
        notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
        return;
      }
    }
    setProjects((old) =>
      old.map((p) =>
        p.id === id
          ? { ...p, steps, stage: steps.some((s) => s.name === p.stage) ? p.stage : steps[0].name }
          : p,
      ),
    );
    setModal('');
    notify('Project delivery steps updated');
  };

  // Submit the cancellation reason for the selected project.
  const cancelProject = async (id, reason) => {
    const target = projects.find((p) => p.id === id);
    if (target?.serverId) {
      const token = localStorage.getItem('stride_token');
      try {
        const response = await fetch(`/api/projects/${target.serverId}/cancellation-requests`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'Could not send cancellation request');
      } catch (error) {
        notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
        return;
      }
    }
    setProjects((old) =>
      old.map((p) =>
        p.id === id
          ? { ...p, cancellationStatus: 'Pending admin review', cancellationReason: reason }
          : p,
      ),
    );
    setModal('');
    notify('Cancellation request sent to the admin; the project stays active');
  };

  // Apply the completion decision allowed for the current role.
  const changeProjectCompletion = async (project, action) => {
    const isAdmin = authUser?.role === 'admin';
    if (
      isAdmin &&
      action === 'cancel' &&
      !window.confirm(
        `Cancel “${project.name}”? This will stop active work and notify the project participants.`,
      )
    )
      return;
    try {
      const response = await fetch(
        isAdmin
          ? `/api/admin/projects/${project.serverId}/status`
          : `/api/projects/${project.serverId}/completion`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not update project status');
      setApiProjects((old) =>
        old.map((item) => (item.id === result.id ? { ...item, ...result } : item)),
      );
      notify(
        action === 'cancel'
          ? 'Project cancelled'
          : result.completed_at
            ? 'Project completed'
            : result.completion_due_at
              ? 'Sent to the client for confirmation'
              : 'Project reopened',
      );
    } catch (error) {
      notify(error.message);
    }
  };
  return { createProject, updateProjectSteps, cancelProject, changeProjectCompletion };
}

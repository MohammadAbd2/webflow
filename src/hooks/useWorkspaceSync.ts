import { applyTaskTriggers } from '../tasks/taskTriggers';
import { useEffect } from 'react';
import { defaultProjectSteps } from '../data/projectSteps';
import { workspaceRequest } from '../api/workspaceRequest';

// Keep the workspace in sync with the signed-in account and its projects.
export function useWorkspaceSync({
  authUser,
  setApiPeople,
  setAccountTotals,
  setApiProjects,
  setWorkspaceLoading,
  setWorkspaceError,
  workspaceReloadKey,
  setApiRequests,
  setAuthUser,
  view,
  setInvites,
  setInvitationsLoading,
  setInvitationsError,
  notify,
  apiProjects,
  setContractFiles,
  setCancellationRequests,
  setProjectTeams,
  setProjects,
  apiPeople,
  setActiveProject,
  setRole,
  setTasks,
}) {
  const isInvitationView = view === 'Invitations';
  // Load trusted server data when an account signs in; never reuse preview data.
  useEffect(() => {
    let active = true;
    if (!authUser) {
      setWorkspaceLoading(false);
      setWorkspaceError('');
      return () => {
        active = false;
      };
    }
    setWorkspaceLoading(true);
    setWorkspaceError('');
    setApiPeople([]);
    setAccountTotals(null);
    setApiProjects([]);
    setApiRequests([]);
    setProjectTeams({});
    setTasks([]);
    setProjects([]);
    setInvites([]);
    setInvitationsLoading(false);
    setInvitationsError('');
    setContractFiles([]);
    setCancellationRequests([]);
    if (!localStorage.getItem('stride_token')) {
      setWorkspaceError('Your session is missing its access token. Sign in again to reload the workspace.');
      setWorkspaceLoading(false);
      return () => {
        active = false;
      };
    }
    async function loadWorkspace() {
      try {
        const [employees, rows] = await Promise.all([
          workspaceRequest('/employees'),
          workspaceRequest('/projects'),
        ]);
        const enriched = await Promise.all(
          rows.map(async (project) => {
            try {
              const steps = await workspaceRequest(`/projects/${project.id}/steps`);
              if (steps.length) return { ...project, steps: steps.map((step) => ({ ...step })) };
            } catch {}
            return { ...project, steps: defaultProjectSteps };
          }),
        );
        if (!active) return;
        setApiPeople(employees);
        setApiProjects(enriched);
      } catch (error) {
        if (active) setWorkspaceError(error.message);
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    }
    loadWorkspace();
    return () => {
      active = false;
    };
  }, [
    authUser,
    workspaceReloadKey,
    setApiPeople,
    setAccountTotals,
    setApiProjects,
    setWorkspaceLoading,
    setWorkspaceError,
    setApiRequests,
    setProjectTeams,
    setTasks,
    setProjects,
    setInvites,
    setInvitationsLoading,
    setInvitationsError,
    setContractFiles,
    setCancellationRequests,
  ]);

  // Keep the administrator's totals independent of the paged people directory.
  useEffect(() => {
    if (authUser?.role !== 'admin' || !localStorage.getItem('stride_token')) {
      setAccountTotals(null);
      return;
    }
    let active = true;
    const refreshTotals = async () => {
      try {
        const result = await workspaceRequest('/admin/users?limit=1&include_total=true');
        if (active) setAccountTotals(result.counts);
      } catch {}
    };
    refreshTotals();
    const timer = setInterval(refreshTotals, 30000);
    window.addEventListener('focus', refreshTotals);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshTotals);
    };
  }, [authUser?.id, authUser?.role, setAccountTotals]);

  // Refresh project status on a timer and when the tab regains focus.
  useEffect(() => {
    if (!authUser?.id) return;
    if (!localStorage.getItem('stride_token')) return;
    let active = true;

    // Refresh lifecycle and roadmap fields, then trigger dependent workspace loaders.
    async function refreshProjectStatus() {
      try {
        const rows = await workspaceRequest('/projects');
        const enriched = await Promise.all(
          rows.map(async (project) => {
            try {
              return { ...project, steps: await workspaceRequest(`/projects/${project.id}/steps`) };
            } catch {}
            return project;
          }),
        );
        if (!active) return;
        setApiProjects((current) => {
          const byId = new Map(enriched.map((row) => [row.id, row]));
          return current.map((project) => {
            const row = byId.get(project.id);
            return row ? { ...project, ...row, steps: row.steps || project.steps } : project;
          });
        });
      } catch {}
    }
    const timer = setInterval(refreshProjectStatus, 15000);
    window.addEventListener('focus', refreshProjectStatus);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshProjectStatus);
    };
  }, [authUser?.id, setApiProjects]);

  // Keep the employee directory current for profile, team, and task displays.
  useEffect(() => {
    if (!authUser?.id || !localStorage.getItem('stride_token')) return;
    let active = true;
    const refreshPeople = async () => {
      try {
        const rows = await workspaceRequest('/employees?limit=50');
        if (active) setApiPeople(rows);
      } catch {}
    };
    refreshPeople();
    const timer = setInterval(refreshPeople, 30000);
    window.addEventListener('focus', refreshPeople);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshPeople);
    };
  }, [authUser?.id, setApiPeople]);

  // Keep the current account up to date across browser tabs.
  useEffect(() => {
    if (!authUser?.id) return;
    let current = true;

    // Refresh the saved account when its details change on the server.
    async function syncAccount() {
      try {
        const user = await workspaceRequest('/auth/me');
        if (!current) return;
        setAuthUser((old) => {
          if (!old || old.id !== user.id || JSON.stringify(old) === JSON.stringify(user)) return old;
          localStorage.setItem('stride_user', JSON.stringify(user));
          return user;
        });
      } catch {}
    }
    const timer = setInterval(syncAccount, 15000);
    window.addEventListener('focus', syncAccount);
    syncAccount();
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener('focus', syncAccount);
    };
  }, [authUser?.id, setAuthUser]);

  // Keep the request lists and admin queue fresh without requiring screen navigation.
  useEffect(() => {
    const canSeeRequests =
      authUser?.role === 'admin' ||
      authUser?.role === 'client' ||
      (authUser?.role === 'employee' && authUser.tags?.includes('product_owner'));
    if (!canSeeRequests) {
      setApiRequests([]);
      return;
    }
    let current = true;
    const refreshRequests = async () => {
      try {
        const rows = await workspaceRequest('/project-requests');
        if (current) setApiRequests(rows);
      } catch {}
    };
    refreshRequests();
    const timer = setInterval(refreshRequests, 15000);
    window.addEventListener('focus', refreshRequests);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshRequests);
    };
  }, [authUser?.id, authUser?.role, authUser?.tags, setApiRequests]);

  // Load invitations for the signed-in employee.
  useEffect(() => {
    if (authUser?.role !== 'employee') {
      setInvites([]);
      setInvitationsLoading(false);
      setInvitationsError('');
      return;
    }
    let active = true;
    setInvites([]);
    setInvitationsLoading(true);
    setInvitationsError('');
    let warned = false;
    const refreshInvitations = async () => {
      try {
        const rows = await workspaceRequest('/invitations');
        if (!active) return;
        warned = false;
        setInvitationsError('');
        setInvitationsLoading(false);
        setInvites(
          rows.map((row) => ({
            id: row.id,
            serverId: row.id,
            project: row.project,
            team: row.team,
            owner: 'Project owner',
            due: 'See project plan',
            role: row.is_scrum_master ? 'Scrum master' : 'Team member',
          })),
        );
      } catch (error) {
        if (active) {
          setInvitationsError(error.message);
          setInvitationsLoading(false);
        }
        if (active && !warned) notify(error.message);
        warned = true;
      }
    };
    refreshInvitations();
    const timer = setInterval(refreshInvitations, 15000);
    window.addEventListener('focus', refreshInvitations);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshInvitations);
    };
  }, [
    authUser?.id,
    authUser?.role,
    isInvitationView,
    notify,
    setInvitationsError,
    setInvitationsLoading,
    setInvites,
  ]);

  // Collect contract versions for every accessible project.
  useEffect(() => {
    if (!authUser || !apiProjects.length) return;
    if (!localStorage.getItem('stride_token')) return;
    let active = true;
    let refreshing = false;
    const refreshContracts = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const groups = await Promise.all(
          apiProjects.map(async (project) => {
            try {
              return (await workspaceRequest(`/projects/${project.id}/contracts`)).map((contract) => ({
                ...contract,
                project_id: project.id,
                project_name: project.name,
                project_owner_id: project.owner_id,
              }));
            } catch {
              return [];
            }
          }),
        );
        if (active) setContractFiles(groups.flat());
      } finally {
        refreshing = false;
      }
    };
    refreshContracts();
    const timer = setInterval(refreshContracts, 15000);
    window.addEventListener('focus', refreshContracts);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshContracts);
    };
  }, [apiProjects, authUser, setContractFiles]);

  // Only administrators review pending cancellations.
  useEffect(() => {
    if (authUser?.role !== 'admin' || !localStorage.getItem('stride_token')) {
      setCancellationRequests([]);
      return;
    }
    let active = true;
    const refreshCancellations = async () => {
      try {
        const rows = await workspaceRequest('/admin/cancellation-requests');
        if (active) setCancellationRequests(rows);
      } catch (error) {
        if (active) notify(error.message);
      }
    };
    refreshCancellations();
    const timer = setInterval(refreshCancellations, 15000);
    window.addEventListener('focus', refreshCancellations);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refreshCancellations);
    };
  }, [authUser?.id, authUser?.role, notify, setCancellationRequests]);

  // Group project teams by the project ID used in the interface.
  useEffect(() => {
    if (!apiProjects.length || !authUser) return;
    if (!localStorage.getItem('stride_token')) return;
    let active = true;
    Promise.all(
      apiProjects.map(async (project) => {
        try {
          const rows = await workspaceRequest(`/projects/${project.id}/teams`);
          return [
            project.id,
            rows.map((team) => ({
              ...team,
              scrumMasterId: team.scrum_master_id,
              members: (team.members || []).map((member) => member.user_id),
              reviewStatus: team.review_status,
            })),
          ];
        } catch {
          return [project.id, []];
        }
      }),
    ).then((entries) => {
      if (active)
        setProjectTeams((old) => ({
          ...old,
          ...Object.fromEntries(entries.map(([id, teams]) => [`api-project-${id}`, teams])),
        }));
    });
    return () => {
      active = false;
    };
  }, [apiProjects, authUser, setProjectTeams]);

  // Convert API records into project cards and preserve the active selection.
  useEffect(() => {
    if (!authUser) return;
    if (!apiProjects.length) {
      setProjects([]);
      return;
    }
    const mapped = apiProjects.map((p) => ({
      id: `api-project-${p.id}`,
      serverId: p.id,
      name: p.name,
      client:
        p.client_name || apiPeople.find((u) => u.id === p.client_id)?.name || `Client #${p.client_id}`,
      description: p.description || '',
      owner:
        p.owner_name ||
        apiPeople.find((u) => u.id === p.owner_id)?.name ||
        authUser.name ||
        `Owner #${p.owner_id}`,
      ownerUserId: p.owner_id,
      clientUserId: p.client_id,
      completedAt: p.completed_at,
      completionDueAt: p.completion_due_at,
      cancellationStatus:
        p.cancellation_status === 'approved'
          ? 'Cancelled'
          : p.cancellation_status === 'pending_admin_review'
            ? 'Pending admin review'
            : null,
      progress: p.progress || 0,
      stage: p.stage || 'Planning',
      steps: p.steps || defaultProjectSteps,
      due: p.target_date || 'TBD',
      health: p.setup_status === 'pending_team_review'
        ? 'Awaiting team review'
        : p.setup_status === 'pending_admin_review'
          ? 'Pending admin approval'
          : p.setup_status === 'approved'
            ? 'On track'
            : 'In setup',
      teamSetupStatus: p.setup_status === 'pending_team_review'
        ? 'Awaiting team review'
        : p.setup_status === 'pending_admin_review'
          ? 'Pending admin approval'
          : p.setup_status === 'approved'
            ? 'Approved'
            : 'Not started',
      color: 'violet',
      contract: 'Check contracts',
      requestOnly: false,
    }));
    setProjects(mapped);
    setActiveProject((current) =>
      current === null || mapped.some((p) => p.id === current) ? current : (mapped[0]?.id ?? null),
    );
  }, [apiProjects, apiPeople, authUser, setProjects, setActiveProject]);

  // Fill in missing roadmap details after project creation.
  useEffect(() => {
    if (
      !authUser ||
      !apiProjects.some((project) => !project.steps?.some((step) => typeof step === 'object' && step.id))
    )
      return;
    let active = true;
    Promise.all(
      apiProjects.map(async (project) => {
        if (project.steps?.some((step) => typeof step === 'object' && step.id))
          return [project.id, null];
        try {
          return [project.id, await workspaceRequest(`/projects/${project.id}/steps`)];
        } catch {
          return [project.id, null];
        }
      }),
    ).then((entries) => {
      const refreshed = entries.filter(([, steps]) => steps?.some((step) => step.id));
      if (active && refreshed.length)
        setApiProjects((old) =>
          old.map((project) => {
            const steps = refreshed.find(([id]) => id === project.id)?.[1];
            return steps ? { ...project, steps } : project;
          }),
        );
    });
    return () => {
      active = false;
    };
  }, [authUser, apiProjects, setApiProjects]);

  // Use the account role to choose the matching navigation menu.
  useEffect(() => {
    if (authUser) {
      const authRole = { admin: 'Admin', employee: 'Employee', client: 'Client' }[authUser.role];
      if (authRole) setRole(authRole);
    }
  }, [authUser, setRole]);

  // Load tasks with their team names and compute dependencies from the same response.
  useEffect(() => {
    if (!authUser || !apiProjects.length) return;
    if (!localStorage.getItem('stride_token')) return;
    let active = true;
    Promise.all(
      apiProjects.map(async (item) => {
        try {
          const [rows, teams] = await Promise.all([
            workspaceRequest(`/projects/${item.id}/tasks`),
            authUser.role === 'client' ? Promise.resolve([]) : workspaceRequest(`/projects/${item.id}/teams`),
          ]);
          return rows.map((task) => {
            const team = teams.find((x) => x.id === task.team_id);
            const assignee = apiPeople.find((x) => x.id === task.assignee_id);
            return {
              ...task,
              id: `api-task-${task.id}`,
              serverId: task.id,
              project: `api-project-${item.id}`,
              label: team?.name || 'Unassigned',
              status:
                { waiting: 'To do', in_progress: 'In progress', in_review: 'In review', done: 'Done' }[
                  task.status
                ] || 'To do',
              priority: (task.priority || 'medium').replace(/^./, (x) => x.toUpperCase()),
              complexity: (task.complexity || 'standard').replace(/^./, (x) => x.toUpperCase()),
              points: task.story_points,
              estimatedHours: task.estimated_hours || Number(task.story_points || 1) * 4,
              assignee: task.assignee_id,
              assigneeName: task.assignee_name || assignee?.name || 'Unassigned',
              due: task.due_date || 'TBD',
              sprintId: task.sprint_id || '',
              projectStepId: task.project_step_id,
              triggerTaskIds: task.trigger_task_ids || [],
              position: task.position || 0,
              completedAt: task.completed_at,
              comments: 0,
              files: 0,
            };
          });
        } catch {
          return [];
        }
      }),
    ).then((groups) => {
      if (active)
        setTasks((old) => [
          ...old.filter((task) => !task.serverId),
          ...applyTaskTriggers(groups.flat()),
        ]);
    });
    return () => {
      active = false;
    };
  }, [authUser, apiProjects, apiPeople, setTasks]);
}

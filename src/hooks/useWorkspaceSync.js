import { applyTaskTriggers } from '../tasks/taskTriggers';
import { useEffect } from 'react';
import { defaultProjectSteps } from '../data/projectSteps';
import { workspaceRequest } from '../api/workspaceRequest';

// Keep the workspace in sync with the signed-in account and its projects.
export function useWorkspaceSync({
  authUser,
  setApiPeople,
  setApiProjects,
  setApiRequests,
  setAuthUser,
  view,
  setInvites,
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
  // Load the directory, projects and project steps when an account signs in.
  useEffect(() => {
    if (authUser) {
      const token = localStorage.getItem('stride_token');
      if (token) {
        const headers = { Authorization: `Bearer ${token}` };
        fetch('/api/employees', { headers })
          .then((r) => (r.ok ? r.json() : []))
          .then(setApiPeople)
          .catch(() => {});
        (async () => {
          try {
            const r = await fetch('/api/projects', { headers });
            if (!r.ok) return;
            const rows = await r.json();
            const enriched = await Promise.all(
              rows.map(async (project) => {
                let steps = [];
                try {
                  const stepResponse = await fetch(`/api/projects/${project.id}/steps`, { headers });
                  if (stepResponse.ok) steps = await stepResponse.json();
                } catch {}
                return {
                  ...project,
                  steps: steps.length
                    ? steps.map((step) => ({ name: step.name, description: step.description }))
                    : defaultProjectSteps,
                };
              }),
            );
            setApiProjects(enriched);
          } catch {}
        })();
        if (
          authUser.role === 'client' ||
          (authUser.role === 'employee' && authUser.tags?.includes('product_owner'))
        )
          fetch('/api/project-requests', { headers })
            .then((r) => (r.ok ? r.json() : []))
            .then(setApiRequests)
            .catch(() => {});
      }
    }
  }, [authUser]);

  // Refresh project status on a timer and when the tab regains focus.
  useEffect(() => {
    if (!authUser?.id) return;
    const token = localStorage.getItem('stride_token');
    let active = true;

    // Merge changed lifecycle fields into the projects already on screen.
    async function refreshProjectStatus() {
      try {
        const response = await fetch('/api/projects', { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const rows = await response.json();
        if (!active) return;
        setApiProjects((current) => {
          const byId = new Map(rows.map((row) => [row.id, row]));
          let changed = false;
          const next = current.map((project) => {
            const row = byId.get(project.id);
            if (
              !row ||
              [
                'completed_at',
                'completion_due_at',
                'cancellation_status',
                'progress',
                'stage',
                'setup_status',
                'client_name',
              ].every((key) => project[key] === row[key])
            )
              return project;
            changed = true;
            return { ...project, ...row };
          });
          return changed ? next : current;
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
  }, [authUser?.id]);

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
  }, [authUser?.id]);

  // Refresh requests when a client or employee opens the request list.
  useEffect(() => {
    if (view !== 'Client requests' || !authUser || authUser.role === 'admin') return;
    let current = true;
    workspaceRequest('/project-requests')
      .then((rows) => {
        if (current) setApiRequests(rows);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [view, authUser]);

  // Load invitations for the signed-in employee.
  useEffect(() => {
    if (authUser?.role !== 'employee') {
      if (authUser) setInvites([]);
      return;
    }
    const token = localStorage.getItem('stride_token');
    let active = true;
    setInvites([]);
    if (!token)
      return () => {
        active = false;
      };
    fetch('/api/invitations', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const rows = await response.json();
        if (!response.ok) throw new Error(rows.detail || 'Could not load invitations');
        if (active)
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
      })
      .catch((error) => {
        if (active) notify(error.message);
      });
    return () => {
      active = false;
    };
  }, [authUser?.id, authUser?.role, view === 'Invitations']);

  // Collect contract versions for every accessible project.
  useEffect(() => {
    if (!authUser || !apiProjects.length) return;
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    let active = true;
    Promise.all(
      apiProjects.map(async (project) => {
        try {
          const response = await fetch(`/api/projects/${project.id}/contracts`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!response.ok) return [];
          return (await response.json()).map((contract) => ({
            ...contract,
            project_id: project.id,
            project_name: project.name,
            project_owner_id: project.owner_id,
          }));
        } catch {
          return [];
        }
      }),
    ).then((groups) => {
      if (active) setContractFiles(groups.flat());
    });
    return () => {
      active = false;
    };
  }, [apiProjects, authUser]);

  // Only administrators review pending cancellations.
  useEffect(() => {
    if (authUser?.role !== 'admin') return;
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    let active = true;
    fetch('/api/admin/cancellation-requests', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const rows = await response.json();
        if (!response.ok) throw new Error(rows.detail || 'Could not load cancellation requests');
        if (active) setCancellationRequests(rows);
      })
      .catch((error) => {
        if (active) notify(error.message);
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  // Group project teams by the project ID used in the interface.
  useEffect(() => {
    if (!apiProjects.length || !authUser) return;
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    let active = true;
    Promise.all(
      apiProjects.map(async (project) => {
        try {
          const response = await fetch(`/api/projects/${project.id}/teams`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!response.ok) return [project.id, []];
          const rows = await response.json();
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
  }, [apiProjects, authUser]);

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
      health: ['pending_admin_review', 'pending_team_review'].includes(p.setup_status)
        ? 'Pending admin approval'
        : p.setup_status === 'approved'
          ? 'On track'
          : 'In setup',
      teamSetupStatus: ['pending_admin_review', 'pending_team_review'].includes(p.setup_status)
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
  }, [apiProjects, apiPeople, authUser]);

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
  }, [authUser?.id, apiProjects]);

  // Use the account role to choose the matching navigation menu.
  useEffect(() => {
    if (authUser) {
      const authRole = { admin: 'Admin', employee: 'Employee', client: 'Client' }[authUser.role];
      if (authRole) setRole(authRole);
    }
  }, [authUser]);

  // Load tasks with their team names and compute dependencies from the same response.
  useEffect(() => {
    if (!authUser || !apiProjects.length) return;
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    let active = true;
    const headers = { Authorization: `Bearer ${token}` };
    Promise.all(
      apiProjects.map(async (item) => {
        try {
          const [taskResponse, teamResponse] = await Promise.all([
            fetch(`/api/projects/${item.id}/tasks`, { headers }),
            authUser.role === 'client'
              ? Promise.resolve(null)
              : fetch(`/api/projects/${item.id}/teams`, { headers }),
          ]);
          if (!taskResponse.ok) return [];
          const [rows, teams] = await Promise.all([
            taskResponse.json(),
            teamResponse?.ok ? teamResponse.json() : [],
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
  }, [authUser, apiProjects, apiPeople]);
}

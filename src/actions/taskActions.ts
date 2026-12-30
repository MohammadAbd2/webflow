import { applyTaskTriggers } from '../tasks/taskTriggers.ts';
import { workspaceRequest } from '../api/workspaceRequest.ts';

const statusCodes = {
  'To do': 'waiting',
  'In progress': 'in_progress',
  'In review': 'in_review',
  Done: 'done',
};

// Keep the board, task queue and open task details in sync.
export function taskActions({
  notify,
  authUser,
  apiPeople,
  projectTeams,
  setTasks,
  setSelectedTask,
  projects,
  activeProject,
  setModal,
  tasks,
}) {
  // Save a drop and renumber the affected board columns.
  const saveTaskPosition = async (task, status, position) => {
    const apiStatus = statusCodes[status] || status;
    let result;
    if (task.serverId) {
      try {
        result = await workspaceRequest(
          `/tasks/${task.serverId}/status?status=${encodeURIComponent(apiStatus)}&position=${position}&assign_to_user=true`,
          { method: 'PATCH' },
        );
      } catch (error) {
        notify(error.message);
        return false;
      }
    }
    const actorId = result?.assignee_id ?? (status === 'To do' ? '' : authUser?.id);
    const member =
      apiPeople.find((person) => String(person.id) === String(actorId)) ||
      (String(actorId) === String(authUser?.id) ? authUser : null);
    const team = projectTeams[task.project]?.find(
      (item) => String(item.id) === String(result?.team_id ?? task.teamId),
    );
    const moved = {
      ...task,
      ...(result
        ? {
            teamId: result.team_id,
            assignee: result.assignee_id,
            assigneeName: member?.name || 'Unassigned',
            label: team?.name || task.label,
          }
        : {}),
      ...(status === 'To do'
        ? { assignee: null, assigneeName: 'Unassigned' }
        : !result && authUser
          ? { assignee: authUser.id, assigneeName: authUser.name }
          : {}),
      status,
      position,
      completedAt:
        result?.completed_at ||
        (status === 'Done' ? task.completedAt || new Date().toISOString() : null),
    };
    setTasks((old) => {
      const current = old.find((item) => item.id === task.id);
      if (!current) return old;
      const source = old
        .filter(
          (item) =>
            item.project === task.project && item.status === current.status && item.id !== task.id,
        )
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      const destination =
        current.status === status
          ? source
          : old
              .filter(
                (item) => item.project === task.project && item.status === status && item.id !== task.id,
              )
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      destination.splice(Math.max(0, Math.min(position, destination.length)), 0, moved);
      return applyTaskTriggers(
        old.map((item) => {
          if (item.id === task.id) return moved;
          if (item.project !== task.project) return item;
          const sourceIndex = source.findIndex((row) => row.id === item.id);
          if (sourceIndex >= 0 && current.status !== status) return { ...item, position: sourceIndex };
          const destIndex = destination.findIndex((row) => row.id === item.id);
          return destIndex >= 0 ? { ...item, position: destIndex } : item;
        }),
      );
    });
    setSelectedTask((current) => (current?.id === task.id ? moved : current));
    return true;
  };

  // Change a task’s status and update dependent tasks.
  const changeTaskStatus = async (task, status) => {
    const apiStatus = statusCodes[status] || status;
    let result;
    if (task.serverId) {
      try {
        result = await workspaceRequest(
          `/tasks/${task.serverId}/status?status=${encodeURIComponent(apiStatus)}`,
          { method: 'PATCH' },
        );
      } catch (error) {
        notify(error.message);
        return false;
      }
    }
    const completedAt =
      result?.completed_at || (status === 'Done' ? task.completedAt || new Date().toISOString() : null);
    setTasks((old) =>
      applyTaskTriggers(
        old.map((item) => (item.id === task.id ? { ...item, status, completedAt } : item)),
      ),
    );
    setSelectedTask((old) => (old?.id === task.id ? { ...old, status, completedAt } : old));
    return true;
  };

  // Save edits and replace the task in both the list and detail view.
  const updateTask = async (task, data) => {
    if (task.serverId) {
      try {
        const result = await workspaceRequest(`/tasks/${task.serverId}`, {
          method: 'PATCH',
          data: {
            title: data.title,
            description: data.description,
            priority: data.priority.toLowerCase(),
            complexity: data.complexity.toLowerCase(),
            story_points: Number(data.points),
            estimated_hours: Number(data.estimatedHours),
            due_date: data.due || null,
            team_id: data.teamId ? Number(data.teamId) : null,
            assignee_id: data.assigneeId ? Number(data.assigneeId) : null,
          },
        });
        const team = projectTeams[task.project]?.find(
          (item) => String(item.id) === String(result.team_id),
        );
        const assignee = apiPeople.find((person) => String(person.id) === String(result.assignee_id));
        const updated = {
          ...task,
          ...result,
          teamId: result.team_id,
          label: team?.name || task.label,
          assignee: result.assignee_id,
          assigneeName: assignee?.name || data.assigneeName || 'Unassigned',
          status:
            { waiting: 'To do', in_progress: 'In progress', in_review: 'In review', done: 'Done' }[
              result.status
            ] || task.status,
          title: result.title,
          description: result.description,
          priority: result.priority.replace(/^./, (letter) => letter.toUpperCase()),
          complexity: result.complexity.replace(/^./, (letter) => letter.toUpperCase()),
          points: result.story_points,
          estimatedHours: result.estimated_hours,
          due: result.due_date || 'TBD',
        };
        setTasks((old) => old.map((item) => (item.id === task.id ? updated : item)));
        setSelectedTask(updated);
        notify('Task updated; assignment and sprint tracking are refreshed.');
        return true;
      } catch (error) {
        notify(error.message);
        return false;
      }
    }
    const team = projectTeams[task.project]?.find((item) => String(item.id) === String(data.teamId));
    const assignee = apiPeople.find((person) => String(person.id) === String(data.assigneeId));
    const updated = {
      ...task,
      ...data,
      teamId: data.teamId,
      label: team?.name || task.label,
      assignee: data.assigneeId || null,
      assigneeName: assignee?.name || data.assigneeName || 'Unassigned',
      points: Number(data.points),
      estimatedHours: Number(data.estimatedHours),
    };
    setTasks((old) => old.map((item) => (item.id === task.id ? updated : item)));
    setSelectedTask(updated);
    notify('Task updated.');
    return true;
  };

  // Save the roadmap stage and links between tasks.
  const saveTaskWorkflow = async (task, data) => {
    let persisted = data;
    if (task.serverId) {
      try {
        const result = await workspaceRequest(`/tasks/${task.serverId}/workflow`, {
          method: 'PATCH',
          data: { project_step_id: data.projectStepId, trigger_task_ids: data.triggerTaskIds },
        });
        persisted = {
          projectStepId: result.project_step_id,
          triggerTaskIds: result.trigger_task_ids || [],
        };
      } catch (error) {
        notify(error.message);
        return false;
      }
    }
    setTasks((old) =>
      applyTaskTriggers(
        old.map((item) =>
          item.id === task.id
            ? {
                ...item,
                projectStepId: persisted.projectStepId,
                triggerTaskIds: persisted.triggerTaskIds,
              }
            : item,
        ),
      ),
    );
    notify('Task workflow saved');
    return true;
  };

  // Delete a persisted task before removing it from the workspace state.
  const deleteTask = async (task) => {
    if (task.serverId) {
      try {
        await workspaceRequest(`/tasks/${task.serverId}`, { method: 'DELETE' });
      } catch (error) {
        notify(error.message);
        return false;
      }
    }
    setTasks((old) => old.filter((item) => item.id !== task.id));
    setSelectedTask((current) => (current?.id === task.id ? null : current));
    notify(task.serverId ? 'Task deleted.' : 'Task deleted from this preview.');
    return true;
  };

  // Duplicate a task in the API or in the clearly local preview workspace.
  const duplicateTask = async (task) => {
    if (task.serverId) {
      try {
        const result = await workspaceRequest(`/tasks/${task.serverId}/duplicate`, { method: 'POST' });
        const team = projectTeams[task.project]?.find(
          (item) => String(item.id) === String(result.team_id),
        );
        const duplicate = {
          ...task,
          ...result,
          id: `api-task-${result.id}`,
          serverId: result.id,
          title: result.title,
          status: 'To do',
          priority: result.priority.replace(/^./, (letter) => letter.toUpperCase()),
          complexity: result.complexity.replace(/^./, (letter) => letter.toUpperCase()),
          teamId: result.team_id,
          label: team?.name || task.label,
          assignee: null,
          assigneeName: 'Unassigned',
          points: result.story_points,
          estimatedHours: result.estimated_hours,
          due: result.due_date || 'TBD',
          sprintId: result.sprint_id || '',
          projectStepId: result.project_step_id,
          triggerTaskIds: result.trigger_task_ids || [],
          comments: 0,
          commentItems: [],
        };
        setTasks((old) => [duplicate, ...old]);
      } catch (error) {
        notify(error.message);
        return false;
      }
    } else {
      setTasks((old) => [
        {
          ...task,
          id: `NS-${Date.now()}`,
          title: `Copy of ${task.title}`,
          status: 'To do',
          assignee: null,
          assigneeName: 'Unassigned',
          comments: 0,
          commentItems: [],
        },
        ...old,
      ]);
    }
    notify(task.serverId ? 'Task duplicated.' : 'Task duplicated in this preview.');
    return true;
  };

  // Create a task for the active project and add it to the queue.
  const addTask = async (data) => {
    const current = projects.find((p) => p.id === activeProject);
    if (current?.serverId && authUser) {
      try {
        const teams = await workspaceRequest(`/projects/${current.serverId}/teams`);
        const team =
          teams.find((t) => String(t.id) === String(data.teamId)) ||
          teams.find((t) => t.name === data.label || t.discipline === data.label);
        const result = await workspaceRequest(`/projects/${current.serverId}/tasks`, {
          method: 'POST',
          data: {
            title: data.title,
            description: data.description || '',
            team_id: team?.id || null,
            assignee_id: data.assignee ? Number(data.assignee) : null,
            priority: (data.priority || 'medium').toLowerCase(),
            complexity: (data.complexity || 'standard').toLowerCase(),
            story_points: data.points || 1,
            due_date: data.due && data.due !== 'TBD' ? data.due : null,
            sprint_id:
              Number.isFinite(Number(data.sprintId)) && data.sprintId ? Number(data.sprintId) : null,
            project_step_id: data.projectStepId ? Number(data.projectStepId) : null,
            ai_generated: !!data.aiGenerated,
          },
        });
        const t = {
          ...data,
          ...result,
          id: `api-task-${result.id}`,
          serverId: result.id,
          project: activeProject,
          label: team?.name || data.label || 'Unassigned',
          status:
            { waiting: 'To do', in_progress: 'In progress', in_review: 'In review', done: 'Done' }[
              result.status
            ] || 'To do',
          priority: (result.priority || 'medium').replace(/^./, (x) => x.toUpperCase()),
          complexity: (result.complexity || 'standard').replace(/^./, (x) => x.toUpperCase()),
          points: result.story_points,
          assignee: result.assignee_id,
          assigneeName: apiPeople.find((p) => p.id === result.assignee_id)?.name || 'Unassigned',
          due: result.due_date || 'TBD',
          sprintId: result.sprint_id || '',
          projectStepId: result.project_step_id,
          triggerTaskIds: result.trigger_task_ids || [],
          estimatedHours: result.estimated_hours,
          comments: 0,
          files: 0,
        };
        setTasks((old) => [t, ...old.filter((item) => item.serverId !== result.id)]);
        if (!data.batch) {
          setModal('');
          notify('Task added to the team queue');
        }
        return true;
      } catch (error) {
        notify(
          error.message === 'Failed to fetch'
            ? 'Cannot reach the API. Check that Docker is running.'
            : error.message,
        );
        return false;
      }
    }
    const t = { ...data, id: `NS-${150 + tasks.length}`, project: activeProject, comments: 0, files: 0 };
    setTasks((old) => [t, ...old]);
    if (!data.batch) {
      setModal('');
      notify('Task added to the team queue');
    }
    return true;
  };
  return {
    saveTaskPosition,
    changeTaskStatus,
    updateTask,
    saveTaskWorkflow,
    addTask,
    deleteTask,
    duplicateTask,
  };
}

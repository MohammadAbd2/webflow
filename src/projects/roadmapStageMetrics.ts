// Calculate task counts and progress for one roadmap stage.
export function roadmapStageMetrics(step, tasks) {
  const stageTasks = tasks.filter((task) =>
    step.id != null
      ? String(task.projectStepId) === String(step.id)
      : String(task.projectStepName || task.stage || '').toLowerCase() === step.name.toLowerCase(),
  );
  const completed = stageTasks.filter((task) => task.status === 'Done').length;
  const active = stageTasks.filter(
    (task) => task.status === 'In progress' || task.status === 'In review',
  ).length;
  // Give active tasks half credit and use the saved percentage for an empty stage.
  const progress = stageTasks.length
    ? Math.round(((completed + active / 2) / stageTasks.length) * 100)
    : Math.round(step.progress || 0);
  const status = stageTasks.length
    ? completed === stageTasks.length
      ? 'done'
      : active || completed
        ? 'in_progress'
        : 'todo'
    : step.status ||
      ((step.progress || 0) >= 100 ? 'done' : (step.progress || 0) > 0 ? 'in_progress' : 'todo');
  return { stageTasks, completed, progress, status };
}

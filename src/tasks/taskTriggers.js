// A completed task activates every task it links to, even when IDs arrive as strings.
export function applyTaskTriggers(tasks) {
  const triggeredIds = new Set(
    tasks
      .filter((task) => task.status === 'Done')
      .flatMap((task) => task.triggerTaskIds || [])
      .map(String),
  );
  return tasks.map((task) => ({
    ...task,
    triggered: triggeredIds.has(String(task.serverId ?? task.id)),
  }));
}

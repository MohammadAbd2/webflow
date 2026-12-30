// Convert completion and cancellation fields into a short project status label.
export function projectStatus(project) {
  if (project.cancellationStatus === 'Cancelled') return 'Cancelled';
  if (project.completedAt) return 'Completed';
  if (project.completionDueAt) return 'Awaiting client confirmation';
  return null;
}

import { Clock3 } from 'lucide-react';

// Show a compact task summary and open its details.
export function TaskCard({ task, onClick }) {
  if (!task) return <div className="empty-task">No active task assigned.</div>;
  return (
    <button className="focus-task" onClick={() => onClick?.(task)}>
      <div>
        <span className="task-id">{task.id}</span>
        <span className={`priority-pill ${task.priority.toLowerCase()}`}>{task.priority}</span>
      </div>
      <b>{task.title}</b>
      <span className="task-card-foot">
        <span className="label-tag">{task.label}</span>
        <span>
          <Clock3 size={13} /> Due {task.due}
        </span>
      </span>
    </button>
  );
}

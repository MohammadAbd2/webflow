import Avatar from '../components/Avatar';
import { MoreHorizontal, Target, Zap } from 'lucide-react';

// Render a draggable task card with its key planning details.
export function TaskCardBoard({ task, open, moving, draggable, onDragStart, onDragEnd, onWorkflow }) {
  return (
    <article
      className={`task-card ${moving ? 'task-card-moving' : ''} ${task.triggered ? 'task-card-triggered' : ''}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <button type="button" className="task-card-open" onClick={open}>
        <div className="task-top">
          <span className="task-id">{task.id}</span>
          <MoreHorizontal size={15} />
        </div>
        <h4>{task.title}</h4>
        {task.triggered && (
          <span className="task-trigger-ready">
            <Zap size={12} /> Ready to start
          </span>
        )}
        <div className="task-tags">
          <span className="label-tag">{task.label}</span>
          <span className={`complexity ${task.complexity.toLowerCase()}`}>{task.complexity}</span>
        </div>
        <div className="task-card-footer">
          <span className="points">
            <Target size={13} />
            {task.points} pts
          </span>
          <span className={`priority-indicator ${task.priority.toLowerCase()}`}>
            {task.priority === 'High' ? '↑↑' : task.priority === 'Medium' ? '↑' : '↓'}
          </span>
          <Avatar id={task.assignee} size="mini-avatar" />
        </div>
      </button>
      <button type="button" className="task-workflow-open" onClick={onWorkflow}>
        Roadmap & triggers
      </button>
    </article>
  );
}

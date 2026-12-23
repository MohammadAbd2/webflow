import { useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';

// Choose which sprint should contain a task.
export function SprintMove({ task, sprints, current, saving, move }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const choices = [
    { id: '', name: 'Backlog' },
    ...sprints.filter((sprint) => sprint.status !== 'completed'),
  ];
  return (
    <div
      className="sprint-move"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        className="sprint-move-trigger"
        type="button"
        ref={button}
        aria-expanded={open}
        disabled={saving}
        aria-label={`Move ${task.title} to another sprint`}
        onClick={() => setOpen((value) => !value)}
      >
        <CalendarDays size={15} />
        <span>{saving ? 'Moving…' : current?.name || 'Backlog'}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="sprint-move-options" role="group" aria-label="Move to">
          {choices.map((item) => {
            const selected = String(item.id) === String(task.sprintId || '');
            return (
              <button
                type="button"
                key={item.id}
                aria-pressed={selected}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  if (!selected) move(task, item.id);
                }}
              >
                <span>
                  <b>{item.name}</b>
                  <small>{item.start ? `${item.start} – ${item.end}` : 'Unscheduled tasks'}</small>
                </span>
                {selected && <Check size={15} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

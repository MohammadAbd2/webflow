import { useRef, useState } from 'react';
import { Check, ChevronDown, FolderKanban } from 'lucide-react';

// Switch the active project from a compact selector.
export function ProjectPicker({ projects, project, onSelect }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);

  // Select a project and close the picker.
  function choose(id) {
    onSelect(id);
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      className="task-project-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="task-project-trigger"
        aria-label={`Project for tasks: ${project?.name || 'Select a project'}`}
        aria-expanded={open}
        disabled={!projects.length}
        onClick={() => setOpen((value) => !value)}
      >
        <FolderKanban size={17} />
        <span>{project?.name || (projects.length ? 'Select a project' : 'No projects available')}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="task-project-options" role="group" aria-label="Available projects">
          {projects.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={item.id === project?.id}
              onClick={() => choose(item.id)}
            >
              <span className={`project-dot ${item.color}`} />
              <span>{item.name}</span>
              {item.id === project?.id && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

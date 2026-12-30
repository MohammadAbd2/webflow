import { useRef, useState } from 'react';
import { Check, ChevronDown, FolderKanban, Search } from 'lucide-react';

// Find and select the project associated with a contract.
export function ContractProjectSearch({ projects, selected, onSelect }) {
  const [query, setQuery] = useState(selected?.name || '');
  const [open, setOpen] = useState(false);
  const field = useRef(null);
  const matches = projects.filter((project) =>
    `${project.name} ${project.client || ''}`
      .toLowerCase()
      .includes((selected ? '' : query).trim().toLowerCase()),
  );
  return (
    <div
      className="contract-project-search"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          field.current?.focus();
          setOpen(false);
        }
      }}
    >
      <div className="form-label">
        <label htmlFor="contract-project">Project</label>
        <span className="contract-project-input">
          <Search size={16} />
          <input
            id="contract-project"
            ref={field}
            value={query}
            placeholder="Search by project or client"
            autoComplete="off"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              onSelect(null);
              setOpen(true);
            }}
          />
          <button
            type="button"
            aria-label="Show available projects"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown size={16} />
          </button>
        </span>
      </div>
      {open && (
        <div className="user-search-results" role="group" aria-label="Matching projects">
          {matches.length ? (
            matches.map((project) => (
              <button
                type="button"
                key={project.id}
                onClick={() => {
                  onSelect(project);
                  setQuery(project.name);
                  field.current?.focus();
                  setOpen(false);
                }}
              >
                <FolderKanban size={16} />
                <span>
                  <b>{project.name}</b>
                  <small>{project.client}</small>
                </span>
                {selected?.id === project.id && <Check size={16} />}
              </button>
            ))
          ) : (
            <p className="user-search-empty" role="status">
              No matching projects.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

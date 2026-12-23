import { useState } from 'react';
import { Plus, X } from 'lucide-react';

// Build a list of employees from individual picks and existing rosters.
export function EmployeeSelections({
  picker: Picker,
  chosen,
  onChange,
  rosters = [],
  exclude = [],
  showChosen = true,
}) {
  const [selected, setSelected] = useState(null);

  // Add eligible employees once, skipping people already selected.
  function add(person) {
    if (person && !exclude.includes(person.id) && !chosen.some((existing) => existing.id === person.id))
      onChange([...chosen, person]);
  }
  return (
    <div className="employee-selections">
      <div className="workflow-actions">
        <div className="employee-selection-picker">
          <Picker
            selected={selected}
            onSelect={setSelected}
            role="employee"
            placeholder="Search employees by name or ID"
          />
        </div>
        <button
          className="secondary-button"
          type="button"
          disabled={
            !selected ||
            exclude.includes(selected.id) ||
            chosen.some((person) => person.id === selected.id)
          }
          onClick={() => {
            add(selected);
            setSelected(null);
          }}
        >
          <Plus size={15} /> Add employee
        </button>
      </div>
      {rosters.map((team) => (
        <details key={team.id}>
          <summary>
            {team.name} · {team.owner_name}
          </summary>
          <div className="workflow-checks">
            {team.members
              .filter((member) => !exclude.includes(member.user_id))
              .map((member) => (
                <label key={member.user_id}>
                  <input
                    type="checkbox"
                    checked={chosen.some((person) => person.id === member.user_id)}
                    onChange={(event) => {
                      if (event.target.checked) add({ id: member.user_id, name: member.name });
                      else onChange(chosen.filter((person) => person.id !== member.user_id));
                    }}
                  />
                  {member.name}
                </label>
              ))}
            {!team.members.some((member) => !exclude.includes(member.user_id)) && (
              <small>No available members.</small>
            )}
          </div>
        </details>
      ))}
      {showChosen && chosen.length > 0 && (
        <div className="workflow-checks">
          {chosen.map((person) => (
            <button
              type="button"
              key={person.id}
              className="secondary-button"
              onClick={() => onChange(chosen.filter((member) => member.id !== person.id))}
              aria-label={`Remove ${person.name}`}
            >
              {person.name}
              <X size={14} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

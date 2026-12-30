import { useState } from 'react';
import { Plus, Search, ShieldCheck, Users, X } from 'lucide-react';

// Choose the lead and rosters for one proposed team.
function ProposalTeam({ team, rosters, picker: Picker, onChange, onRemove }) {
  const [query, setQuery] = useState('');
  const matches = rosters.filter((row) =>
    `${row.name} ${row.owner_name}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  // Include or exclude a roster in the current team.
  function toggle(row, checked) {
    onChange({
      ...team,
      lead: team.lead || (checked ? { id: row.owner_id, name: row.owner_name } : null),
      rosterIds: checked ? [...team.rosterIds, row.id] : team.rosterIds.filter((id) => id !== row.id),
    });
  }
  return (
    <div className="team-config enabled">
      <div className="team-name-edit">
        <Users size={17} />
        <input
          aria-label="Team name"
          value={team.name}
          maxLength={120}
          placeholder="Project team name"
          onChange={(event) => onChange({ ...team, name: event.target.value })}
        />
        <button
          type="button"
          className="icon-plain"
          aria-label={`Remove ${team.name || 'team'}`}
          onClick={onRemove}
        >
          <X size={16} />
        </button>
      </div>
      <div className="team-config-fields proposal-fields">
        <div>
          <span className="config-caption">SCRUM MASTER</span>
          <Picker
            selected={team.lead}
            onSelect={(lead) => onChange({ ...team, lead })}
            role="employee"
            tag="scrum_master"
            preserveSelection
            placeholder="Search scrum masters by name or ID"
          />
        </div>
        <div>
          <label className="config-caption" htmlFor={`roster-search-${team.key}`}>
            WORKSPACE TEAMS
          </label>
          <div className="user-search-input-wrap">
            <Search size={15} />
            <input
              id={`roster-search-${team.key}`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search teams by name or scrum master"
            />
          </div>
          <div className="workflow-checks">
            {matches.map((row) => (
              <label key={row.id}>
                <input
                  type="checkbox"
                  checked={team.rosterIds.includes(row.id)}
                  onChange={(event) => toggle(row, event.target.checked)}
                />
                <span>
                  <b>{row.name}</b>
                  <small>
                    {row.owner_name} · {row.members.length} members
                  </small>
                </span>
              </label>
            ))}
            {!matches.length && (
              <small>
                {query
                  ? 'No matching teams.'
                  : 'No reusable teams are available. You can still select a scrum master.'}
              </small>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Let the project owner add or remove teams in a proposal.
export function ProjectTeamProposal({ teams, setTeams, rosters, picker }) {
  return (
    <>
      <div className="team-config-list">
        {teams.map((team) => (
          <ProposalTeam
            key={team.key}
            team={team}
            rosters={rosters}
            picker={picker}
            onChange={(updated) =>
              setTeams((old) => old.map((row) => (row.key === team.key ? updated : row)))
            }
            onRemove={() => setTeams((old) => old.filter((row) => row.key !== team.key))}
          />
        ))}
      </div>
      <div className="team-add-row">
        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            setTeams((old) => [
              ...old,
              { key: crypto.randomUUID(), name: '', lead: null, rosterIds: [] },
            ])
          }
        >
          <Plus size={15} /> Add a project team
        </button>
      </div>
      <div className="form-note">
        <ShieldCheck size={16} />
        <span>
          Scrum masters review each proposal first. The admin approves completed proposals before
          employees receive project invitations.
        </span>
      </div>
    </>
  );
}

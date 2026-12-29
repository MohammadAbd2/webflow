import { SprintSelect } from '../sprints/SprintSelect';
import { Sparkles } from 'lucide-react';

// Choose where to place tasks drafted from a project scope.
export function ScopeFields({ selectedTeamId, setSelectedTeamId, availableTeams, sprintOptions }) {
  return (
    <>
      <div className="form-row">
        <label className="form-label">
          Team
          <select
            name="teamId"
            value={selectedTeamId}
            onChange={(event) => setSelectedTeamId(event.target.value)}
          >
            <option value="">Choose later / unassigned</option>
            {availableTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <SprintSelect sprints={sprintOptions} allowDistribution />
      </div>
      <label className="form-label">
        Project scope
        <textarea
          required
          name="scope"
          rows="6"
          placeholder="Paste project deliverables, acceptance criteria, or requirements. Use one deliverable per line."
          autoFocus
        />
      </label>
      <div className="form-note">
        <Sparkles size={16} />
        <span>
          A configured provider can draft tasks from the scope; otherwise Webflow creates local
          suggestions. Review every draft before adding it to a backlog or sprint plan.
        </span>
      </div>
    </>
  );
}

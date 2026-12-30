import { SprintSelect } from '../sprints/SprintSelect';
import { UserSearchPicker } from '../people/UserSearchPicker';
import { people } from '../data/people';
import { Zap } from 'lucide-react';

// Collect task details, placement and optional assignment.
export function TaskFields({
  selectedTeamId,
  setSelectedTeamId,
  setSelectedAssignee,
  availableTeams,
  sprintOptions,
  selectedAssignee,
}) {
  return (
    <>
      <label className="form-label">
        Task title
        <input required name="title" placeholder="What needs to get done?" autoFocus />
      </label>
      <label className="form-label">
        Description
        <textarea
          name="description"
          rows={3}
          placeholder="Add context, acceptance criteria, or links…"
        />
      </label>
      <div className="form-row">
        <label className="form-label">
          Team
          <select
            name="teamId"
            value={selectedTeamId}
            required
            onChange={(event) => {
              setSelectedTeamId(event.target.value);
              setSelectedAssignee(null);
            }}
          >
            <option value="">Select project team</option>
            {(availableTeams.length
              ? availableTeams
              : [
                  { id: 'preview-frontend', name: 'Frontend' },
                  { id: 'preview-design', name: 'Product design' },
                  { id: 'preview-backend', name: 'Backend' },
                  { id: 'preview-content', name: 'Content & SEO' },
                ]
            ).map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <SprintSelect sprints={sprintOptions} />
      </div>
      <div className="form-row">
        <label className="form-label">
          Complexity
          <select name="complexity">
            <option value="standard">Standard</option>
            <option value="simple">Simple</option>
            <option value="complex">Complex</option>
          </select>
        </label>
        <label className="form-label">
          Priority
          <select name="priority">
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>
      <div className="form-row">
        <div className="form-label">
          Assignee <span className="form-hint">Leave empty to use smart assignment.</span>
          <UserSearchPicker
            selected={selectedAssignee}
            onSelect={setSelectedAssignee}
            role="employee"
            teamId={selectedTeamId}
            allowedIds={(() => {
              const team = availableTeams.find((item) => String(item.id) === String(selectedTeamId));
              return (
                team?.members
                  ?.filter((member) =>
                    typeof member === 'object' ? member.status === 'accepted' : true,
                  )
                  .map((member) => (typeof member === 'object' ? member.user_id : member)) || null
              );
            })()}
            placeholder={selectedTeamId ? 'Search team members by name or ID…' : 'Select a team first'}
            fallback={Object.entries(people).map(([id, person]) => ({ ...person, id }))}
          />
          <input type="hidden" name="assigneeId" value={selectedAssignee?.id || ''} />
        </div>
        <label className="form-label">
          Story points
          <select name="points">
            <option>2</option>
            <option>1</option>
            <option>3</option>
            <option>5</option>
            <option>8</option>
            <option>13</option>
          </select>
        </label>
      </div>
      <label className="form-label">
        Due date
        <input type="date" name="due" />
      </label>
      <div className="form-note">
        <Zap size={16} />
        <span>
          Tasks can go to the backlog or any sprint. Complex work is suggested for the highest-level
          available team member.
        </span>
      </div>
    </>
  );
}

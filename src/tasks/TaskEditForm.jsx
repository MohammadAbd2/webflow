import { useState } from 'react';
import { UserSearchPicker } from '../people/UserSearchPicker';

// Validate and save editable task details.
export function TaskEditForm({ task, onSave, onCancel, apiPeople = [], availableTeams = [] }) {
  const [draft, setDraft] = useState({
    title: task.title || '',
    description: task.description || '',
    priority: task.priority || 'Medium',
    complexity: task.complexity || 'Standard',
    points: task.points ?? 1,
    estimatedHours: task.estimatedHours ?? Number(task.points || 1) * 4,
    due: task.due === 'TBD' ? '' : task.due || '',
  });
  const initialTeam =
    availableTeams.find((team) => String(team.id) === String(task.teamId)) ||
    availableTeams.find((team) => team.name === task.label);
  const [teamId, setTeamId] = useState(String(initialTeam?.id || task.teamId || ''));
  const initialAssignee =
    apiPeople.find((person) => String(person.id) === String(task.assignee)) ||
    (task.assignee ? { id: task.assignee, name: task.assigneeName || 'Assigned teammate' } : null);
  const [assignee, setAssignee] = useState(initialAssignee);
  const [busy, setBusy] = useState(false);

  // Validate the edited fields and pass them to the task update handler.
  const submit = async (event) => {
    event.preventDefault();
    if (!draft.title.trim() || Number(draft.points) < 0 || Number(draft.estimatedHours) <= 0) return;
    setBusy(true);
    try {
      if (
        await onSave(task, {
          ...draft,
          title: draft.title.trim(),
          points: Number(draft.points),
          estimatedHours: Number(draft.estimatedHours),
          teamId,
          assigneeId: assignee?.id || null,
          assigneeName: assignee?.name || 'Unassigned',
        })
      )
        onCancel();
    } finally {
      setBusy(false);
    }
  };
  const team = availableTeams.find((item) => String(item.id) === String(teamId));
  const acceptedMembers =
    team?.members
      ?.filter((member) => (typeof member === 'object' ? member.status === 'accepted' : true))
      .map((member) => (typeof member === 'object' ? member.user_id : member)) || null;
  return (
    <form className="task-edit-form" onSubmit={submit}>
      <label>
        Task name
        <input
          required
          maxLength="240"
          value={draft.title}
          onChange={(event) => setDraft((old) => ({ ...old, title: event.target.value }))}
        />
      </label>
      <label>
        Description
        <textarea
          rows="4"
          value={draft.description}
          onChange={(event) => setDraft((old) => ({ ...old, description: event.target.value }))}
        />
      </label>
      <div className="form-row">
        <label>
          Team
          <select
            value={teamId}
            onChange={(event) => {
              setTeamId(event.target.value);
              setAssignee(null);
            }}
          >
            <option value="">No team</option>
            {availableTeams.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-label">
          Assigned to
          <UserSearchPicker
            selected={assignee}
            onSelect={setAssignee}
            role="employee"
            teamId={teamId}
            allowedIds={acceptedMembers}
            placeholder={teamId ? 'Search team members…' : 'Choose a team first'}
            fallback={apiPeople}
            preserveSelection
          />
        </div>
      </div>
      <div className="form-row">
        <label>
          Priority
          <select
            value={draft.priority}
            onChange={(event) => setDraft((old) => ({ ...old, priority: event.target.value }))}
          >
            {['Low', 'Medium', 'High'].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Complexity
          <select
            value={draft.complexity}
            onChange={(event) => setDraft((old) => ({ ...old, complexity: event.target.value }))}
          >
            {['Simple', 'Standard', 'Complex'].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          Story points
          <input
            type="number"
            min="0"
            max="1000"
            step="1"
            value={draft.points}
            onChange={(event) => setDraft((old) => ({ ...old, points: event.target.value }))}
          />
        </label>
        <label>
          Estimated hours
          <input
            type="number"
            min="0.25"
            max="10000"
            step="0.25"
            value={draft.estimatedHours}
            onChange={(event) => setDraft((old) => ({ ...old, estimatedHours: event.target.value }))}
          />
        </label>
      </div>
      <label>
        Due date
        <input
          type="date"
          value={draft.due}
          onChange={(event) => setDraft((old) => ({ ...old, due: event.target.value }))}
        />
      </label>
      <div className="task-workflow-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-button" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

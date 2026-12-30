import { useState } from 'react';
import { Search } from 'lucide-react';

// Edit a task’s roadmap stage and prerequisite links.
export function TaskWorkflowEditor({ task, tasks, stages, contractSigned, saveTaskWorkflow, close }) {
  const [stepId, setStepId] = useState(task.projectStepId == null ? '' : String(task.projectStepId));
  const [triggerIds, setTriggerIds] = useState((task.triggerTaskIds || []).map(String));
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const candidates = tasks.filter((other) => other.id !== task.id && other.project === task.project);
  const visible = candidates.filter((other) =>
    `${other.title} ${other.id} ${other.serverId || ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  // Add or remove a prerequisite from the task draft.
  const toggle = (id) =>
    setTriggerIds((old) =>
      old.includes(String(id)) ? old.filter((item) => item !== String(id)) : [...old, String(id)],
    );

  // Persist the chosen roadmap stage and prerequisite tasks.
  const save = async () => {
    setBusy(true);
    try {
      if (
        await saveTaskWorkflow(task, {
          projectStepId: stepId ? Number(stepId) : null,
          triggerTaskIds: triggerIds.map((id) => (task.serverId ? Number(id) : id)),
        })
      )
        close();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="task-workflow-editor">
      <label>
        Roadmap stage
        <select
          disabled={!!task.sprintId && !contractSigned}
          value={stepId}
          onChange={(event) => setStepId(event.target.value)}
        >
          <option value="">Unassigned</option>
          {stages
            .filter((stage) => stage.id)
            .map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
        </select>
      </label>
      {task.sprintId && !contractSigned && (
        <small className="sprint-lock-note">
          Stage assignment is locked until the contract is approved or signed.
        </small>
      )}
      <div className="task-trigger-picker">
        <b>Trigger these cards when this task is done</b>
        <label className="task-trigger-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search cards by name or ID"
          />
        </label>
        <small>
          {triggerIds.length} trigger{triggerIds.length === 1 ? '' : 's'} selected
        </small>
        <div className="task-trigger-results">
          {visible.map((other) => {
            const id = other.serverId ?? other.id;
            return (
              <label className="task-trigger-option" key={other.id}>
                <input
                  type="checkbox"
                  checked={triggerIds.includes(String(id))}
                  onChange={() => toggle(id)}
                />
                <span>
                  <b>{other.title}</b>
                  <small>
                    {other.id} · {other.status}
                  </small>
                </span>
                {other.triggered && <em>Ready</em>}
              </label>
            );
          })}
          {!visible.length && (
            <p className="activity-empty">
              {search
                ? 'No cards match that name or ID.'
                : 'No other project cards are available to trigger.'}
            </p>
          )}
        </div>
      </div>
      <div className="task-workflow-actions">
        <button type="button" className="secondary-button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary-button" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save workflow'}
        </button>
      </div>
    </div>
  );
}

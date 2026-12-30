import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';

// Record the outcomes and next actions from a sprint review.
export function SprintReviewForm({ sprint, project, onSaved, notify }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(() => ({
    what_went_well: sprint.what_went_well || '',
    what_went_wrong: sprint.what_went_wrong || '',
    next_actions: sprint.next_actions || '',
    delivery_date: sprint.end || sprint.end_date || '',
  }));
  useEffect(
    () =>
      setDraft({
        what_went_well: sprint.what_went_well || '',
        what_went_wrong: sprint.what_went_wrong || '',
        next_actions: sprint.next_actions || '',
        delivery_date: sprint.end || sprint.end_date || '',
      }),
    [
      sprint.id,
      sprint.what_went_well,
      sprint.what_went_wrong,
      sprint.next_actions,
      sprint.end,
      sprint.end_date,
    ],
  );

  // Submit the sprint outcomes and send the saved review to the parent.
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const updated = await workspaceRequest(
        `/projects/${project.serverId}/sprints/${sprint.id}/review`,
        { method: 'PATCH', data: draft },
      );
      const { sprints: updatedSprints, ...reviewedSprint } = updated;
      onSaved(reviewedSprint);
      updatedSprints?.forEach((row) => onSaved(row));
      setOpen(false);
      notify('Sprint retrospective and upcoming sprint dates saved.');
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  };
  if (!project?.serverId)
    return (
      <div className="sprint-review">
        <small>Retrospectives are available for saved project sprints.</small>
      </div>
    );
  if (sprint.status !== 'active' && sprint.status !== 'completed')
    return (
      <div className="sprint-review">
        <small>Start this sprint before recording its retrospective.</small>
      </div>
    );
  return (
    <div className="sprint-review">
      <button className="text-button" type="button" onClick={() => setOpen((value) => !value)}>
        {sprint.status === 'completed' ? 'View / edit retrospective' : 'Add sprint retrospective'}
      </button>
      {sprint.status === 'completed' && !open && (
        <div className="sprint-review-summary">
          <b>Retrospective · {sprint.name}</b>
          <span>Delivery date: {sprint.end || sprint.end_date}</span>
          <p>
            <strong>What went well:</strong> {sprint.what_went_well || 'Not recorded.'}
          </p>
          <p>
            <strong>What went wrong:</strong> {sprint.what_went_wrong || 'Not recorded.'}
          </p>
          <p>
            <strong>What are we going to do:</strong> {sprint.next_actions || 'Not recorded.'}
          </p>
        </div>
      )}
      {open && (
        <form className="sprint-review-form" onSubmit={save}>
          <label>
            What went well?
            <textarea
              rows={2}
              value={draft.what_went_well}
              onChange={(event) => setDraft((old) => ({ ...old, what_went_well: event.target.value }))}
            />
          </label>
          <label>
            What went wrong?
            <textarea
              rows={2}
              value={draft.what_went_wrong}
              onChange={(event) => setDraft((old) => ({ ...old, what_went_wrong: event.target.value }))}
            />
          </label>
          <label>
            What are we going to do?
            <textarea
              rows={2}
              value={draft.next_actions}
              onChange={(event) => setDraft((old) => ({ ...old, next_actions: event.target.value }))}
            />
          </label>
          <label>
            Delivery date
            <input
              type="date"
              required
              min={sprint.start || sprint.start_date}
              value={draft.delivery_date}
              onChange={(event) => setDraft((old) => ({ ...old, delivery_date: event.target.value }))}
            />
          </label>
          <button className="primary-button" disabled={busy}>
            {busy
              ? 'Saving…'
              : sprint.status === 'active'
                ? 'Save review & close sprint'
                : 'Save retrospective'}
          </button>
        </form>
      )}
    </div>
  );
}

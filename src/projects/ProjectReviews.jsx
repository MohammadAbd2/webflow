import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';

// Collect and display project ratings for the people who delivered the work.
export function ProjectReviews({ project, role, authUser, apiPeople, saveRating, notify }) {
  const [teams, setTeams] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!project.serverId || !authUser || !project.completedAt) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    Promise.all([
      workspaceRequest(`/projects/${project.serverId}/teams`, { signal: controller.signal }),
      workspaceRequest(`/projects/${project.serverId}/reviews`, { signal: controller.signal }),
    ])
      .then(([teamRows, reviewRows]) => {
        setTeams(teamRows);
        setReviews(reviewRows);
        setError('');
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [project.serverId, project.completedAt, authUser?.id]);
  if (!project.serverId || !project.completedAt || !authUser || authUser.role === 'admin') return null;
  const targets = [];
  if (authUser.role === 'client' && String(authUser.id) === String(project.clientUserId)) {
    targets.push({
      id: project.ownerUserId,
      name:
        apiPeople.find((person) => String(person.id) === String(project.ownerUserId))?.name ||
        project.owner ||
        'Project owner',
      role: 'Product owner',
    });
  }
  if (
    authUser.role === 'employee' &&
    String(authUser.id) === String(project.ownerUserId) &&
    authUser.tags?.includes('product_owner')
  ) {
    for (const team of teams) {
      const person = apiPeople.find((item) => String(item.id) === String(team.scrum_master_id));
      targets.push({
        id: team.scrum_master_id,
        name:
          person?.name ||
          team.members.find((member) => member.user_id === team.scrum_master_id)?.name ||
          `Employee #${team.scrum_master_id}`,
        role: `Scrum master · ${team.name}`,
      });
    }
  }
  if (authUser.role === 'employee' && authUser.tags?.includes('scrum_master')) {
    for (const team of teams.filter((item) => String(item.scrum_master_id) === String(authUser.id))) {
      for (const member of team.members.filter(
        (item) => item.status === 'accepted' && !item.is_scrum_master,
      )) {
        const person = apiPeople.find((item) => String(item.id) === String(member.user_id));
        targets.push({
          id: member.user_id,
          name: person?.name || member.name,
          role: `Team member · ${team.name}`,
        });
      }
    }
  }
  const uniqueTargets = [
    ...new Map(
      targets
        .filter((target) => String(target.id) !== String(authUser.id))
        .map((target) => [String(target.id), target]),
    ).values(),
  ];

  // Save feedback for one eligible participant in the completed project.
  async function submit(target) {
    const draft = drafts[target.id] || {};
    if (!draft.rating) {
      notify('Choose a star rating before submitting');
      return;
    }
    setBusy(target.id);
    setError('');
    try {
      const result = await saveRating(
        target.id,
        draft.rating,
        project.serverId,
        'Overall',
        draft.comment || '',
      );
      setReviews((old) => [
        result,
        ...old.filter(
          (item) =>
            !(
              String(item.employee_id) === String(target.id) &&
              String(item.reviewer_id) === String(authUser.id)
            ),
        ),
      ]);
      notify(`Review saved for ${target.name}`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="panel project-reviews-panel">
      <div className="panel-heading">
        <div>
          <h2>Project reviews</h2>
          <p>
            {authUser.role === 'client'
              ? 'Rate the product owner after confirming project completion.'
              : authUser.tags?.includes('product_owner')
                ? 'Rate the scrum masters on your completed project.'
                : 'Rate the team members in your completed project teams.'}
          </p>
        </div>
        <span className="stage-badge">Completed</span>
      </div>
      {loading && <p>Loading review options…</p>}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {!loading && !uniqueTargets.length && !error && (
        <p className="team-summary-empty">
          There are no eligible teammates to review for this completed project.
        </p>
      )}
      {uniqueTargets.map((target) => {
        const existing = reviews.find(
          (item) =>
            String(item.employee_id) === String(target.id) &&
            String(item.reviewer_id) === String(authUser.id),
        );
        const draft = drafts[target.id] || {
          rating: existing?.rating || 0,
          comment: existing?.comment || '',
        };
        return (
          <article className="project-review-target" key={target.id}>
            <div className="project-review-person">
              <Avatar
                id={target.id}
                name={target.name}
                image={
                  apiPeople.find((person) => String(person.id) === String(target.id))?.profile_photo_url
                }
                size="mini-avatar"
              />
              <span>
                <b>{target.name}</b>
                <small>{target.role}</small>
              </span>
            </div>
            <div className="project-review-rating" aria-label={`Rate ${target.name} out of five stars`}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-label={`${value} stars`}
                  className={draft.rating >= value ? 'rated' : ''}
                  onClick={() =>
                    setDrafts((old) => ({ ...old, [target.id]: { ...draft, rating: value } }))
                  }
                >
                  ★
                </button>
              ))}
            </div>
            <label className="project-review-comment">
              <span>Optional feedback</span>
              <textarea
                rows="2"
                value={draft.comment}
                onChange={(event) =>
                  setDrafts((old) => ({
                    ...old,
                    [target.id]: { ...draft, comment: event.target.value },
                  }))
                }
                maxLength={2000}
              />
            </label>
            <button
              className="primary-button"
              disabled={busy !== null || !draft.rating}
              onClick={() => submit(target)}
            >
              {busy === target.id ? 'Saving…' : existing ? 'Update review' : 'Submit review'}
            </button>
          </article>
        );
      })}
    </section>
  );
}

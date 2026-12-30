import Avatar from '../components/Avatar';
import EmptyState from '../components/EmptyState';
import { useEffect, useState } from 'react';
import { people } from '../data/people';
import { Check, Users } from 'lucide-react';
import { workspaceRequest } from '../api/workspaceRequest';

// Let team participants review proposed membership changes.
export function TeamReview({
  projects,
  projectTeams,
  reviewTeam,
  authUser,
  apiPeople = [],
  role,
  refreshTeams,
}) {
  const [drafts, setDrafts] = useState({});
  useEffect(() => {
    if (!localStorage.getItem('stride_token')) return;
    let active = true;
    projects
      .filter((p) => p.serverId)
      .forEach(async (project) => {
        try {
          const rows = await workspaceRequest(`/projects/${project.serverId}/teams`);
          if (!active) return;
          refreshTeams?.(
            project.id,
            rows.map((t) => ({
              ...t,
              scrumMasterId: t.scrum_master_id,
              members: t.members.map((m) => m.user_id),
              scrumMasterStatus: t.review_status === 'approved' ? 'accepted' : 'pending',
              reviewStatus: t.review_status,
            })),
          );
        } catch {}
      });
    return () => {
      active = false;
    };
  }, [projects, refreshTeams]);
  const canReview =
    role === 'Employee' &&
    (!authUser || authUser.tags?.some((tag) => ['scrum_master', 'product_owner'].includes(tag)));
  const personId = Object.entries(people).find(([, p]) => p.name === authUser?.name)?.[0];
  const selectableEmployees = apiPeople.length
    ? apiPeople
        .filter((person) => person.role === 'employee' && !person.tags?.includes('product_owner'))
        .map((person) => person.id)
    : authUser
      ? []
      : ['MK', 'AL', 'SR', 'RP', 'TN'];
  // Resolve a member ID to a display name, falling back to the ID.
  const label = (id) =>
    apiPeople.find((person) => String(person.id) === String(id))?.name || people[id]?.name || String(id);
  const visible = projects.filter((p) =>
    (projectTeams[p.id] || []).some(
      (t) => t.reviewStatus === 'pending' || t.reviewStatus === 'owner_review',
    ),
  );
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> TEAM COMPOSITION
          </div>
          <h1>Team review</h1>
          <p className="lead">
            Scrum masters confirm or refine the proposed team. Project owners approve any changes.
          </p>
        </div>
      </div>
      <div className="request-grid">
        {visible
          .flatMap((project) =>
            (projectTeams[project.id] || [])
              .map((team, index) => ({ project, team, index }))
              .filter(
                (x) => x.team.reviewStatus === 'pending' || x.team.reviewStatus === 'owner_review',
              ),
          )
          .map(({ project, team, index }) => {
            const ownTeam =
              !authUser ||
              team.scrumMasterId === authUser.id ||
              String(team.scrumMasterId) === String(personId);
            const ownerReview = team.reviewStatus === 'owner_review';
            const isProjectOwner =
              !authUser ||
              (String(authUser.id) === String(project.ownerUserId) &&
                authUser.tags?.includes('product_owner'));
            const current = drafts[`${project.id}-${index}`] || team.members || [];
            // Add or remove a member in the current review draft.
            const toggle = (id) =>
              setDrafts((old) => ({
                ...old,
                [`${project.id}-${index}`]: current.includes(id)
                  ? current.filter((x) => x !== id)
                  : [...current, id],
              }));
            return (
              <article className="panel request-card" key={`${project.id}-${index}`}>
                <div className="request-card-head">
                  <span className="stage-badge">
                    {ownerReview ? 'Owner approval' : 'Scrum master review'}
                  </span>
                  <small>{team.name}</small>
                </div>
                <h2>{project.name}</h2>
                <p>Scrum master: {label(team.scrumMasterId) || 'Assigned lead'}</p>
                <div className="team-review-members">
                  {selectableEmployees.map((id) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked={current.some((x) => String(x) === String(id))}
                        disabled={ownerReview || !ownTeam}
                        onChange={() => toggle(id)}
                      />
                      <Avatar id={id} name={label(id)} size="mini-avatar" />
                      {label(id)}
                    </label>
                  ))}
                  {!selectableEmployees.length && (
                    <small>No active employee accounts are available for this team.</small>
                  )}
                </div>
                {ownerReview && canReview && isProjectOwner ? (
                  <button
                    className="primary-button request-accept"
                    onClick={() => reviewTeam(project.id, index, 'owner_approve')}
                  >
                    Accept revised team <Check size={15} />
                  </button>
                ) : (
                  !ownerReview &&
                  canReview &&
                  ownTeam && (
                    <div className="team-review-actions">
                      <button
                        className="secondary-button"
                        onClick={() => reviewTeam(project.id, index, 'approve')}
                      >
                        Accept team <Check size={15} />
                      </button>
                      <button
                        className="primary-button"
                        onClick={() => reviewTeam(project.id, index, 'edit', current)}
                      >
                        Propose member edits <Users size={15} />
                      </button>
                    </div>
                  )
                )}
              </article>
            );
          })}
        {!visible.length && (
          <EmptyState
            icon={Users}
            title="No team reviews waiting"
            text="New team proposals appear here for their scrum masters."
          />
        )}
      </div>
    </>
  );
}

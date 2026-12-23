import { projectStatus } from '../projects/projectStatus';
import { Check, FolderKanban } from 'lucide-react';

// Give administrators a focused list of project lifecycle controls.
export function AdminProjectStatusList({ projects, notify, onChanged }) {
  const rows = projects.filter((project) => project.serverId);

  // Update a project’s lifecycle status from the admin list.
  async function change(project, action) {
    if (
      action === 'cancel' &&
      !window.confirm(
        `Cancel “${project.name}”? This will stop active work and notify the project participants.`,
      )
    )
      return;
    try {
      const response = await fetch(`/api/admin/projects/${project.serverId}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not update project status');
      onChanged(result);
      notify(
        action === 'cancel'
          ? 'Project cancelled'
          : action === 'complete'
            ? 'Project marked as completed'
            : 'Project reopened',
      );
    } catch (error) {
      notify(error.message);
    }
  }
  return (
    <section className="panel admin-project-status-panel">
      <div className="panel-heading">
        <div>
          <h2>
            All live projects <span className="count-bubble">{rows.length}</span>
          </h2>
          <p>Review project details and update delivery status.</p>
        </div>
      </div>
      {rows.length ? (
        <div className="admin-project-status-list">
          {rows.map((project) => {
            const status = projectStatus(project) || project.health || 'In progress';
            return (
              <article className="admin-project-status-row" key={project.serverId}>
                <div className="admin-project-status-info">
                  <span className="project-glyph violet">
                    <FolderKanban size={17} />
                  </span>
                  <div>
                    <b>{project.name}</b>
                    <small>
                      Client: {project.client} · Product owner: {project.owner}
                    </small>
                    <small>
                      {project.stage} · {project.progress}% complete · Due {project.due}
                    </small>
                  </div>
                </div>
                <span className={`stage-badge ${status.toLowerCase().replaceAll(' ', '-')}`}>
                  {status}
                </span>
                <div className="admin-project-status-actions">
                  {status !== 'Completed' && status !== 'Cancelled' && (
                    <button className="accept-button" onClick={() => change(project, 'complete')}>
                      <Check size={14} /> Mark completed
                    </button>
                  )}
                  {status !== 'Cancelled' && (
                    <button className="decline-button" onClick={() => change(project, 'cancel')}>
                      Cancel
                    </button>
                  )}
                  {(status === 'Completed' || status === 'Cancelled') && (
                    <button className="secondary-button" onClick={() => change(project, 'reopen')}>
                      Reopen
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="admin-loading">No live projects are available.</div>
      )}
    </section>
  );
}

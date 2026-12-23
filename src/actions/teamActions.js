import { workspaceRequest } from '../api/workspaceRequest';
import { people } from '../data/people';

// Coordinate team proposals, invitations and approval decisions.
export function teamActions({
  setProjectTeams,
  activeProject,
  notify,
  projects,
  setApiProjects,
  setProjects,
  setModal,
  projectTeams,
  switchView,
  invites,
  setInvites,
  apiPeople,
}) {
  // Confirm removal and update the project’s member list.
  const removeTeamMember = async (group, member) => {
    if (!group.id || !group.projectId) return;
    if (!window.confirm(`Remove ${member.name} from ${group.name}?`)) return;
    try {
      await workspaceRequest(`/teams/${group.id}/members/${member.id}`, { method: 'DELETE' });
      setProjectTeams((old) => ({
        ...old,
        [activeProject]: old[activeProject]?.map((team) =>
          team.id === group.id
            ? { ...team, members: team.members.filter((id) => String(id) !== String(member.id)) }
            : team,
        ),
      }));
      notify(`${member.name} was removed from ${group.name}`);
    } catch (error) {
      notify(error.message);
    }
  };

  // Submit the proposed teams together for administrative review.
  const saveProjectTeams = async (id, teams) => {
    const project = projects.find((item) => item.id === id);
    if (!project?.serverId) {
      notify('Select a saved project before submitting teams');
      return false;
    }
    try {
      const rows = await workspaceRequest(`/projects/${project.serverId}/teams/batch`, {
        method: 'POST',
        data: {
          teams: teams.map((team) => ({
            name: team.name,
            discipline: team.name,
            scrum_master_id: team.scrumMasterId,
            roster_team_ids: team.rosterIds,
          })),
        },
      });
      setProjectTeams((old) => ({
        ...old,
        [id]: rows.map((team) => ({
          ...team,
          scrumMasterId: team.scrum_master_id,
          members: team.members.map((member) => member.user_id),
          reviewStatus: team.review_status,
        })),
      }));
      setApiProjects((old) =>
        old.map((item) =>
          item.id === project.serverId ? { ...item, setup_status: 'pending_admin_review' } : item,
        ),
      );
      setProjects((old) =>
        old.map((item) =>
          item.id === id
            ? { ...item, teamSetupStatus: 'Pending admin approval', health: 'Pending approval' }
            : item,
        ),
      );
      setModal('');
      notify('Project proposal submitted for admin review');
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  };

  // Record the membership decision for one proposed team.
  const reviewTeam = async (projectId, index, action, members) => {
    const project = projects.find((p) => p.id === projectId);
    const current = projectTeams[projectId] || [];
    const selected = current[index];
    if (project?.serverId && selected?.id) {
      const token = localStorage.getItem('stride_token');
      try {
        const endpoint =
          action === 'owner_approve'
            ? `/api/teams/${selected.id}/review/owner`
            : `/api/teams/${selected.id}/review`;
        const options =
          action === 'owner_approve'
            ? { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
            : {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  accept: action === 'approve',
                  member_ids: (members || selected.members).map(Number),
                }),
              };
        const response = await fetch(endpoint, options);
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail || 'Team review failed');
        const teamResponse = await fetch(`/api/projects/${project.serverId}/teams`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const rows = await teamResponse.json();
        if (!teamResponse.ok) throw new Error(rows.detail || 'Could not refresh team status');
        const fresh = rows.map((t) => ({
          ...t,
          scrumMasterId: t.scrum_master_id,
          members: t.members.map((m) => m.user_id),
          scrumMasterStatus: t.review_status === 'approved' ? 'accepted' : 'pending',
          reviewStatus: t.review_status,
        }));
        setProjectTeams((old) => ({ ...old, [projectId]: fresh }));
        if (body.project_status === 'pending_admin_review') {
          setProjects((old) =>
            old.map((p) =>
              p.id === projectId
                ? { ...p, teamSetupStatus: 'Pending admin approval', health: 'Pending approval' }
                : p,
            ),
          );
          switchView('Approvals');
          notify('Team proposal is ready for admin approval');
        } else
          notify(
            action === 'edit' ? 'Member changes sent to the project owner' : 'Team review recorded',
          );
        return;
      } catch (error) {
        notify(error.message);
        return;
      }
    }
    const proposed = current.map((team, i) =>
      i === index
        ? {
            ...team,
            members: members || team.members,
            scrumMasterStatus: action === 'approve' ? 'accepted' : team.scrumMasterStatus,
            reviewStatus:
              action === 'edit'
                ? 'owner_review'
                : action === 'owner_approve'
                  ? 'approved'
                  : action === 'approve'
                    ? 'approved'
                    : team.reviewStatus,
          }
        : team,
    );
    const allApproved =
      proposed.length > 0 && proposed.every((team) => team.reviewStatus === 'approved');
    setProjectTeams((old) => ({ ...old, [projectId]: proposed }));
    if (allApproved) {
      setProjects((old) =>
        old.map((p) =>
          p.id === projectId
            ? { ...p, teamSetupStatus: 'Pending admin approval', health: 'Pending approval' }
            : p,
        ),
      );
      switchView('Approvals');
      notify('Team proposal is ready for admin approval');
    } else {
      notify(action === 'edit' ? 'Member changes sent to the project owner' : 'Team review recorded');
    }
  };

  // Accept or decline an invitation and update the pending list.
  const inviteAction = async (id, accept) => {
    const invite = invites.find((item) => item.id === id);
    if (invite?.serverId) {
      const token = localStorage.getItem('stride_token');
      try {
        const response = await fetch(`/api/invitations/${invite.serverId}/respond`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accept }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'Could not update invitation');
      } catch (error) {
        notify(error.message === 'Failed to fetch' ? 'Cannot reach the API.' : error.message);
        return;
      }
    }
    setInvites((old) => old.filter((i) => i.id !== id));
    notify(accept ? 'Invitation accepted · welcome to the project' : 'Invitation declined');
  };

  // Approve the project setup and update its displayed status.
  const markApproved = async (id) => {
    const p = projects.find((x) => x.id === id);
    if (p?.serverId) {
      const token = localStorage.getItem('stride_token');
      try {
        const response = await fetch(`/api/admin/projects/${p.serverId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail || 'Project approval failed');
      } catch (error) {
        notify(error.message);
        return;
      }
    }
    setProjects((old) =>
      old.map((x) =>
        x.id === id
          ? {
              ...x,
              health: 'On track',
              teamSetupStatus: 'Approved',
              contract: 'Approved · pending signatures',
            }
          : x,
      ),
    );
    const proposed = projectTeams[id] || [];
    setInvites((old) => [
      ...old,
      ...proposed.flatMap((t) =>
        t.members.map((member) => ({
          id: Date.now() + Math.random(),
          project: p?.name || 'Project',
          team: t.name,
          owner: p?.owner || 'Project owner',
          due: p?.due || 'TBD',
          role:
            apiPeople.find((u) => String(u.id) === String(member))?.role ||
            people[member]?.role ||
            'Team member',
        })),
      ),
    ]);
    notify('Project setup approved · team invitations sent');
  };
  return { removeTeamMember, saveProjectTeams, reviewTeam, inviteAction, markApproved };
}

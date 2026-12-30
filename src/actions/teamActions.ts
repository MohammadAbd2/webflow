import { workspaceRequest } from '../api/workspaceRequest';
import { people } from '../data/people';

// Coordinate team proposals, invitations and approval decisions.
export function teamActions({
  setProjectTeams,
  setTasks,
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
  // Invite an employee to an active project team and keep the workspace roster current.
  const addTeamMember = async (group, member) => {
    if (!group.id || !group.projectId || !member?.id) return false;
    try {
      const result = await workspaceRequest(`/teams/${group.id}/invitations`, {
        method: 'POST',
        data: { user_ids: [member.id] },
      });
      const projectId = projects.find((project) => String(project.serverId) === String(group.projectId))?.id || activeProject;
      const members = (result.team?.members || []).map((item) => item.user_id);
      setProjectTeams((old) => ({
        ...old,
        [projectId]: old[projectId]?.map((team) =>
          String(team.id) === String(group.id) ? { ...team, members } : team,
        ),
      }));
      notify(result.invited ? `${member.name} was invited to ${group.name}` : `${member.name} is already on ${group.name}`);
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  };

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
      setTasks((old) =>
        old.map((task) =>
          String(task.teamId) === String(group.id) && String(task.assignee) === String(member.id) && task.status !== 'Done'
            ? { ...task, assignee: null, assigneeName: 'Unassigned', status: 'To do', completedAt: null }
            : task,
        ),
      );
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
      try {
        const endpoint =
          action === 'owner_approve'
            ? `/teams/${selected.id}/review/owner`
            : `/teams/${selected.id}/review`;
        const options =
          action === 'owner_approve'
            ? { method: 'POST' }
            : {
                method: 'POST',
                data: {
                  accept: action === 'approve',
                  member_ids: (members || selected.members).map(Number),
                },
              };
        const body = await workspaceRequest(endpoint, options);
        const rows = await workspaceRequest(`/projects/${project.serverId}/teams`);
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
      try {
        await workspaceRequest(`/invitations/${invite.serverId}/respond`, {
          method: 'POST',
          data: { accept },
        });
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
    let serverProject;
    if (p?.serverId) {
      try {
        serverProject = await workspaceRequest(`/admin/projects/${p.serverId}/approve`, {
          method: 'POST',
        });
      } catch (error) {
        notify(error.message);
        return;
      }
      setApiProjects((old) =>
        old.map((item) => (item.id === serverProject.id ? { ...item, ...serverProject } : item)),
      );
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
    if (!p?.serverId) {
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
    }
    notify('Project setup approved · team invitations sent');
  };
  return { addTeamMember, removeTeamMember, saveProjectTeams, reviewTeam, inviteAction, markApproved };
}

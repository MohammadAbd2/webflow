import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { EmployeeSelections } from './EmployeeSelections';
import { Plus } from 'lucide-react';

// Select employees to invite to a roster or project team.
function InviteMembers({ team, rosters = [], picker, project = false, notify, onUpdate }) {
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  const exclude = team.members
    .filter((member) => member.status !== 'rejected')
    .map((member) => member.user_id);

  // Submit the selected employees and show the updated membership.
  async function invite(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await workspaceRequest(
        `/${project ? 'teams' : 'roster-teams'}/${team.id}/invitations`,
        { method: 'POST', data: { user_ids: chosen.map((person) => person.id) } },
      );
      onUpdate(result.team);
      setChosen([]);
      notify(`${result.invited} invitation${result.invited === 1 ? '' : 's'} sent`);
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="team-invite-form" onSubmit={invite}>
      <EmployeeSelections
        picker={picker}
        chosen={chosen}
        onChange={setChosen}
        rosters={rosters}
        exclude={exclude}
      />
      <button className="primary-button" disabled={busy || !chosen.length}>
        {busy ? 'Sending…' : 'Send invitations'}
      </button>
    </form>
  );
}

// Manage the scrum master’s reusable rosters and project teams.
export function ScrumTeams({ picker, notify }) {
  const [teams, setTeams] = useState([]);
  const [rosters, setRosters] = useState([]);
  const [projects, setProjects] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reload the teams and rosters available to this scrum master.
  async function reload() {
    setLoading(true);
    try {
      const [own, all, assigned] = await Promise.all([
        workspaceRequest('/roster-teams?mine=true'),
        workspaceRequest('/roster-teams'),
        workspaceRequest('/scrum-master/project-teams'),
      ]);
      setTeams(own);
      setRosters(all);
      setProjects(assigned);
      setError('');
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    reload();
  }, []);

  // Save a new roster for future project proposals.
  async function create(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const team = await workspaceRequest('/roster-teams', { method: 'POST', data: { name } });
      setTeams((old) => [...old, team]);
      setName('');
      notify('Team created');
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="welcome-row">
        <div>
          <h1>Teams</h1>
          <p className="lead">Build reusable teams and invite colleagues to projects you lead.</p>
        </div>
        <button className="secondary-button" onClick={reload}>
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
      <section className="panel workflow-panel">
        <h2>Your teams</h2>
        <form className="workflow-actions" onSubmit={create}>
          <label>
            Team name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={120}
              required
            />
          </label>
          <button className="primary-button" disabled={busy}>
            <Plus size={16} /> Create team
          </button>
        </form>
        {loading && <p>Loading teams…</p>}
        {teams.map((team) => (
          <article className="team-workflow-card" key={team.id}>
            <h3>{team.name}</h3>
            <div className="workflow-checks">
              {team.members.map((member) => (
                <span className="stage-badge" key={member.user_id}>
                  {member.name} · {member.status}
                </span>
              ))}
            </div>
            <InviteMembers
              team={team}
              picker={picker}
              notify={notify}
              onUpdate={(updated) =>
                setTeams((old) => old.map((row) => (row.id === updated.id ? updated : row)))
              }
            />
          </article>
        ))}
      </section>
      <section className="panel workflow-panel">
        <h2>Project invitations</h2>
        <p>Select employees from any team or search for an individual.</p>
        {!loading && !projects.length && <p>You are not leading any approved, open projects yet.</p>}
        {projects.map((team) => (
          <article className="team-workflow-card" key={team.id}>
            <h3>
              {team.project_name} · {team.name}
            </h3>
            <InviteMembers
              team={team}
              rosters={rosters}
              project
              picker={picker}
              notify={notify}
              onUpdate={(updated) =>
                setProjects((old) => old.map((row) => (row.id === updated.id ? updated : row)))
              }
            />
          </article>
        ))}
      </section>
    </>
  );
}

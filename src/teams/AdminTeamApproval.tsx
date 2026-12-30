import { useState } from 'react';
import { EmployeeSelections } from './EmployeeSelections';
import { Check, ShieldCheck } from 'lucide-react';
import { workspaceRequest } from '../api/workspaceRequest';

// Edit the proposed lead and members before approval.
function AdminTeamEditor({ team, picker: Picker, onSave, disabled }) {
  const leadName = team.members.find((person) => person.user_id === team.scrum_master_id)?.name;
  const [lead, setLead] = useState({
    id: team.scrum_master_id,
    name: leadName || `Employee #${team.scrum_master_id}`,
  });
  const [chosen, setChosen] = useState(
    team.members
      .filter((member) => !member.is_scrum_master)
      .map((member) => ({ id: member.user_id, name: member.name })),
  );
  const [rejected, setRejected] = useState([]);
  const [saved, setSaved] = useState(false);
  const ids = chosen.filter((person) => person.id !== lead?.id).map((person) => person.id);
  return (
    <section className="team-workflow-card">
      <h4>{team.name}</h4>
      <div className="form-label">
        Scrum master
        <Picker
          selected={lead}
          onSelect={(value) => {
            if (value && value.id !== lead?.id && lead) setRejected((old) => [...old, lead]);
            setLead(value);
            setSaved(false);
          }}
          role="employee"
          tag="scrum_master"
          preserveSelection
          placeholder="Search for a replacement scrum master"
        />
      </div>
      {[...chosen, ...rejected]
        .filter((person) => person.id !== lead?.id)
        .map((person) => {
          const declined = rejected.some((item) => item.id === person.id);
          return (
            <div className="workflow-row" key={person.id}>
              <span>
                {person.name} · {declined ? 'Rejected' : 'Selected'}
              </span>
              <button
                className={declined ? 'secondary-button' : 'decline-button'}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setSaved(false);
                  if (declined) {
                    setRejected((old) => old.filter((item) => item.id !== person.id));
                    setChosen((old) => [...old, person]);
                  } else {
                    setChosen((old) => old.filter((item) => item.id !== person.id));
                    setRejected((old) => [...old, person]);
                  }
                }}
              >
                {declined ? 'Restore' : 'Reject'}
              </button>
            </div>
          );
        })}
      <EmployeeSelections
        picker={Picker}
        chosen={chosen}
        onChange={(value) => {
          setChosen(value);
          setRejected((old) => old.filter((person) => !value.some((item) => item.id === person.id)));
          setSaved(false);
        }}
        exclude={lead ? [lead.id] : []}
        showChosen={false}
      />
      <button
        className="secondary-button"
        type="button"
        disabled={disabled || !lead}
        onClick={async () => {
          if (await onSave({ scrum_master_id: lead.id, member_ids: ids })) setSaved(true);
        }}
      >
        <Check size={15} /> {saved ? 'Members saved' : 'Accept selected members'}
      </button>
    </section>
  );
}

// Let an administrator check each proposed team and approve the project.
export function AdminTeamApproval({ project, picker, notify, onApproved }) {
  const [teams, setTeams] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState([]);
  const [editing, setEditing] = useState([]);
  const base = `/admin/projects/${project.serverId}`;

  // Load the proposed teams for this project.
  async function load() {
    try {
      setTeams(await workspaceRequest(`/projects/${project.serverId}/teams`));
      setError('');
    } catch (error) {
      setError(error.message);
    }
  }

  // Apply the administrator’s membership changes to one team.
  async function save(team, data) {
    setBusy(true);
    try {
      const updated = await workspaceRequest(`${base}/teams/${team.id}`, { method: 'PATCH', data });
      setTeams((old) => old.map((row) => (row.id === updated.id ? updated : row)));
      setReviewed((old) => [...new Set([...old, team.id])]);
      setEditing((old) => old.filter((id) => id !== team.id));
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Submit the reviewed team setup and refresh the parent screen.
  async function approve() {
    setBusy(true);
    try {
      const updated = await workspaceRequest(`${base}/approve`, { method: 'POST' });
      onApproved(updated);
      notify('Proposal approved · project invitations sent');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="team-workflow-card">
      <h3>{project.name}</h3>
      <p>
        {project.owner} proposed teams for {project.client}.
      </p>
      {!teams && (
        <button className="secondary-button" onClick={load}>
          Review proposed members
        </button>
      )}
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
      {teams?.map((team) =>
        reviewed.includes(team.id) && !editing.includes(team.id) ? (
          <div key={team.id} className="workflow-row">
            <div>
              <strong>{team.name}</strong>
              <p>{team.members.map((member) => member.name).join(', ')}</p>
            </div>
            <button className="secondary-button" onClick={() => setEditing((old) => [...old, team.id])}>
              Edit accepted members
            </button>
          </div>
        ) : (
          <AdminTeamEditor
            key={team.id}
            team={team}
            picker={picker}
            onSave={(data) => save(team, data)}
            disabled={busy}
          />
        ),
      )}
      {teams && (
        <button
          className="primary-button"
          disabled={busy || !teams.length || reviewed.length !== teams.length || editing.length > 0}
          onClick={approve}
        >
          <ShieldCheck size={16} /> Approve request
        </button>
      )}
    </article>
  );
}

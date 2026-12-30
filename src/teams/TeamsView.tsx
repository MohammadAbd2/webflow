import EmptyState from '../components/EmptyState';
import Avatar from '../components/Avatar';
import { useState } from 'react';
import { people } from '../data/people';
import { ChevronDown, ChevronRight, Plus, Users } from 'lucide-react';

// List project teams and expose the actions available to their members.
export function TeamsView({
  groups = [],
  apiPeople = [],
  authUser,
  projectOwnerId,
  openProfile,
  onRemove,
  onAdd,
  UserSearchPicker,
}) {
  const [expanded, setExpanded] = useState(null);
  const [selectedMember, setSelectedMember] = useState(null);

  // Look up a team member in the project directory.
  const findPerson = (id) =>
    apiPeople.find((person) => String(person.id) === String(id)) ||
    people[id] || { id, name: `Employee #${id}` };
  return (
    <section className="teams-grid" aria-label="Project teams">
      {!groups.length && (
        <div className="panel workflow-panel">
          <EmptyState
            icon={Users}
            title="No project teams yet"
            text="Teams will appear here after the project owner submits a team proposal."
          />
        </div>
      )}
      {groups.map((group) => {
        const lead = findPerson(group.lead);
        const members = [
          ...new Map<string, any>(
            group.members.map((id) => {
              const person = findPerson(id);
              return [String(person.id ?? id), person] as [string, any];
            }),
          ).values(),
        ];
        const isExpanded = expanded === group.name;
        const canEditMembers =
          authUser?.role === 'admin' ||
          (authUser?.role === 'employee' &&
            ((authUser.tags?.includes('product_owner') && String(authUser.id) === String(projectOwnerId)) ||
              (authUser.tags?.includes('scrum_master') && String(authUser.id) === String(group.lead))));
        return (
          <article
            className={`panel team-card ${isExpanded ? 'team-card-expanded' : ''}`}
            key={group.name}
          >
            <button
              type="button"
              className="team-card-toggle"
              aria-expanded={isExpanded}
              onClick={() => setExpanded(isExpanded ? null : group.name)}
            >
              <span className={`team-mark ${group.color}`}>
                <Users size={18} />
              </span>
              <span className="team-card-title">
                <b>{group.name}</b>
                <small>
                  {group.stage || 'Project'} team · {members.length} members
                </small>
              </span>
              <ChevronDown size={16} />
            </button>
            <div className="team-lead-row">
              <span>SCRUM MASTER</span>
              <button type="button" className="team-person-link" onClick={() => openProfile?.(lead.id)}>
                <Avatar
                  id={lead.id}
                  name={lead.name}
                  image={lead.profile_photo_url}
                  size="mini-avatar"
                />
                <b>{lead.name}</b>
              </button>
            </div>
            {isExpanded && (
              <div className="team-members-expanded">
                <h4>Team members</h4>
                {canEditMembers && UserSearchPicker && (
                  <div className="team-member-add">
                    <UserSearchPicker
                      selected={selectedMember}
                      onSelect={setSelectedMember}
                      role="employee"
                      placeholder="Search employees to add"
                    />
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={!selectedMember || members.some((member) => String(member.id) === String(selectedMember.id))}
                      onClick={async () => {
                        if (await onAdd?.(group, selectedMember)) setSelectedMember(null);
                      }}
                    >
                      <Plus size={15} /> Add member
                    </button>
                  </div>
                )}
                {members.map((member) => (
                  <div className="team-member-row" key={member.id}>
                    <button
                      type="button"
                      className="team-member-link"
                      onClick={() => openProfile?.(member.id)}
                    >
                      <Avatar
                        id={member.id}
                        name={member.name}
                        image={member.profile_photo_url}
                        size="mini-avatar"
                      />
                      <span>
                        <b>{member.name}</b>
                        <small>
                          {String(member.id) === String(group.lead) ? 'Scrum master' : 'Team member'}
                        </small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                    {String(member.id) !== String(group.lead) &&
                      canEditMembers && (
                        <button
                          type="button"
                          className="decline-button team-remove-button"
                          onClick={() => onRemove?.(group, member)}
                        >
                          Remove
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              className="team-card-view"
              onClick={() => setExpanded(isExpanded ? null : group.name)}
            >
              {isExpanded ? 'Hide team members' : 'View team members'} <ChevronRight size={14} />
            </button>
          </article>
        );
      })}
    </section>
  );
}

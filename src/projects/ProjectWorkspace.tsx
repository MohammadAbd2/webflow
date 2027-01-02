import Progress from '../components/Progress';
import Avatar from '../components/Avatar';
import ActivityFeed from '../components/ActivityFeed';
import { useEffect, useState } from 'react';
import { defaultProjectSteps } from '../data/projectSteps';
import { people } from '../data/people';
import { ArrowRight, Bell, Check, FileText, Plus, Settings2, Users, X } from 'lucide-react';
import { ProjectCompletionControls } from './ProjectCompletionControls';
import {
  ownerAgreementLockMessage,
  ownerAgreementReadyForWork,
} from '../contracts/contractStatus';
import { ProjectReviews } from './ProjectReviews';
import { roadmapStageMetrics } from './roadmapStageMetrics';
import { RoadmapControls } from './RoadmapControls';
import { SprintLifecyclePanel } from '../sprints/SprintLifecyclePanel';
import { Board } from '../tasks/Board';
import { TeamsView } from '../teams/TeamsView';
import { ProjectCharts } from './ProjectCharts';
import { ProjectContributionChart } from './ProjectContributionChart';

// Assemble the project plan, roadmap, teams, activity, and delivery views.
export function ProjectWorkspace({
  project,
  role,
  authUser,
  apiPeople,
  saveRating,
  openProfile,
  notify,
  tasks,
  workflowTasks = tasks,
  teamGroups,
  setView,
  setModal,
  setSelectedTask,
  changeProjectCompletion,
  changeTaskStatus,
  saveTaskPosition,
  saveTaskWorkflow,
  removeTeamMember,
  addTeamMember,
  UserSearchPicker,
  hasContractNotification = false,
  projectContracts = [],
}) {
  const [tab, setTab] = useState('Overview');
  const [sprintRevision, setSprintRevision] = useState(0);
  const steps = (project.steps?.length ? project.steps : defaultProjectSteps).map((step) =>
    typeof step === 'string' ? step : step.name,
  );
  const currentIndex = Math.max(
    0,
    steps.findIndex((step) => step === project.stage),
  );
  const canEditSteps =
    authUser?.role === 'admin' ||
    (authUser?.role === 'employee' &&
      authUser.id === project.ownerUserId &&
      authUser.tags?.includes('product_owner'));
  const latestOwnerContract = [...projectContracts]
    .filter((contract) => String(contract.uploaded_by) === String(project.ownerUserId))
    .sort((left, right) => Number(right.version) - Number(left.version) || Number(right.id) - Number(left.id))[0];
  const contractApproved = ownerAgreementReadyForWork(
    latestOwnerContract,
    project.clientUserId,
    project.ownerUserId,
  );
  const contractLockMessage = ownerAgreementLockMessage(
    projectContracts,
    project.clientUserId,
    project.ownerUserId,
  );
  useEffect(() => {
    if (role === 'Client') setTab('Overview');
  }, [role]);

  // Find the name of the scrum master assigned to a team.
  const scrumMasterName = (id) =>
    apiPeople.find((person) => String(person.id) === String(id))?.name ||
    people[id]?.name ||
    'Unassigned';
  return (
    <>
      <div className="workspace-title-row">
        <div>
          <div className="eyebrow">
            <span className={`project-dot ${project.color}`} /> PROJECT WORKSPACE{' '}
            <span className="eyebrow-sep">/</span> {project.name.toUpperCase()}
          </div>
          <h1>{project.name}</h1>
          <p className="lead">{project.description}</p>
        </div>
        <div className="heading-actions">
          {project.serverId &&
            project.teamSetupStatus === 'Not started' &&
            (authUser?.role === 'admin' ||
              (authUser?.id === project.ownerUserId && authUser.tags?.includes('product_owner'))) && (
              <button className="secondary-button" onClick={() => setModal('teams')}>
                <Users size={15} /> Select project teams
              </button>
            )}
          {canEditSteps && (
            <button className="secondary-button" onClick={() => setModal('steps')}>
              <Settings2 size={15} /> Edit steps
            </button>
          )}
          <button className="secondary-button" onClick={setView}>
            <FileText size={16} /> Contract
            {hasContractNotification && <Bell className="contract-notice-icon" size={14} aria-label="Unread contract updates" />}
          </button>
          {role === 'Client' && project.cancellationStatus !== 'Pending admin review' && (
            <button className="secondary-button" onClick={() => setModal('cancel')}>
              <X size={15} /> Request cancellation
            </button>
          )}
          {role === 'Client' && project.cancellationStatus === 'Pending admin review' && (
            <span className="cancel-request-badge">Cancellation under review</span>
          )}
          {role !== 'Client' && (
            <button className="primary-button" onClick={() => setModal('task')}>
              <Plus size={16} /> Add task
            </button>
          )}
        </div>
      </div>
      <ProjectCompletionControls
        project={project}
        authUser={authUser}
        onChange={changeProjectCompletion}
      />
      <ProjectReviews
        project={project}
        authUser={authUser}
        apiPeople={apiPeople}
        saveRating={saveRating}
        notify={notify}
      />
      <div className="project-snapshot">
        <div className="snapshot-overview">
          <div className="snapshot-label">
            PROJECT PROGRESS <b>{project.progress}%</b>
          </div>
          <Progress value={project.progress} />
          <div className="snapshot-stage">
            <span>Current phase</span>
            <b>{project.stage}</b>
          </div>
        </div>
        <div className="snapshot-divider" />
        <div className="snapshot-milestones">
          <span className="snapshot-label">DELIVERY ROADMAP</span>
          <div className="milestone-steps">
            {(project.steps?.length ? project.steps : defaultProjectSteps).map((step, index) => {
              const stage = typeof step === 'string' ? { name: step } : step;
              const metrics = roadmapStageMetrics(stage, workflowTasks);
              const circumference = 2 * Math.PI * 15;
              return (
                <div
                  className={`milestone ${stage.name === project.stage ? 'current' : ''}`}
                  key={stage.id || stage.name}
                >
                  <span
                    className={`roadmap-progress ${metrics.status}`}
                    role="img"
                    aria-label={`${stage.name}: ${metrics.progress}% complete, ${metrics.status === 'done' ? 'done' : metrics.status === 'in_progress' ? 'in progress' : 'to do'}`}
                  >
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <circle className="roadmap-progress-track" cx="20" cy="20" r="15" />
                      <circle
                        className="roadmap-progress-value"
                        cx="20"
                        cy="20"
                        r="15"
                        strokeDasharray={circumference}
                        strokeDashoffset={circumference * (1 - metrics.progress / 100)}
                      />
                      <text x="20" y="20">
                        {index + 1}
                      </text>
                    </svg>
                  </span>
                  <b>{stage.name}</b>
                </div>
              );
            })}
          </div>
        </div>
        <div className="snapshot-divider" />
        <div className="snapshot-owner">
          <span className="snapshot-label">PROJECT OWNER</span>
          <div>
            <Avatar
              id={project.ownerUserId || 'JD'}
              name={
                apiPeople.find((person) => String(person.id) === String(project.ownerUserId))?.name ||
                project.owner
              }
            />
            <span>
              <b>
                {apiPeople.find((person) => String(person.id) === String(project.ownerUserId))?.name ||
                  project.owner ||
                  'Project owner'}
              </b>
              <small>Project owner</small>
            </span>
          </div>
        </div>
      </div>
      <RoadmapControls
        project={project}
        authUser={authUser}
        teams={teamGroups}
        tasks={workflowTasks}
        notify={notify}
      />
      <div className="workspace-tabs">
        {(role === 'Client'
          ? ['Overview', 'Charts', 'Activity']
          : ['Overview', 'Task board', 'Teams', 'Charts', 'Activity']
        ).map((item) => (
          <button className={tab === item ? 'selected' : ''} key={item} onClick={() => setTab(item)}>
            {item}
            {item === 'Task board' && <span>{tasks.length}</span>}
          </button>
        ))}
      </div>
      {tab === 'Overview' && (
        <div className="workspace-overview">
          <div className="panel phase-panel">
            <div className="panel-heading">
              <div>
                <h2>Delivery phases</h2>
                <p>Shared progress, from first sketch to launch.</p>
              </div>
              <span className="client-visible">
                <span /> Client visible
              </span>
            </div>
            {steps.map((step, index) => (
              <div className={`phase-row ${step === project.stage ? 'phase-current' : ''}`} key={step}>
                <span className={`phase-number ${index < currentIndex ? 'finished' : ''}`}>
                  {index < currentIndex ? <Check size={14} /> : `0${index + 1}`}
                </span>
                <div className="phase-copy">
                  <b>{step}</b>
                  <small>
                    {project.steps?.[index]?.description ||
                      defaultProjectSteps.find((item) => item.name === step)?.description ||
                      'Project delivery milestone.'}
                  </small>
                </div>
                <span
                  className={`phase-status ${step === project.stage ? 'in-progress-phase' : index < currentIndex ? 'done-phase' : ''}`}
                >
                  {step === project.stage
                    ? 'In progress'
                    : index < currentIndex
                      ? 'Completed'
                      : 'Up next'}
                </span>
                <span className="phase-percent">
                  {index < currentIndex ? '100%' : step === project.stage ? `${project.progress}%` : '—'}
                </span>
              </div>
            ))}
          </div>
          <div className="workspace-side">
            <div className="panel team-summary">
              <div className="panel-heading">
                <div>
                  <h2>Project teams</h2>
                  <p>One scrum master for every team.</p>
                </div>
                <button className="text-button" onClick={() => setTab('Teams')}>
                  View all
                </button>
              </div>
              {teamGroups.length ? (
                teamGroups.slice(0, 3).map((group) => (
                  <button
                    type="button"
                    className="team-summary-row team-summary-button"
                    key={group.name}
                    onClick={() => setTab('Teams')}
                  >
                    <span className={`team-mark ${group.color}`}>
                      <Users size={15} />
                    </span>
                    <span>
                      <b>{group.name}</b>
                      <small>
                        {group.members.length} members · Scrum master {scrumMasterName(group.lead)}
                      </small>
                    </span>
                    <span className="team-live">
                      <i />
                      Active
                    </span>
                  </button>
                ))
              ) : (
                <p className="team-summary-empty">No project teams have been added yet.</p>
              )}
            </div>
            <div className="panel contract-summary">
              <div className="contract-icon">
                <FileText size={17} />
              </div>
              <div>
                <b>Project contract</b>
                <small>{project.contract}</small>
              </div>
              <button className="icon-plain contract-summary-action" onClick={setView} aria-label="Open project contracts">
                <ArrowRight size={16} />
                {hasContractNotification && <Bell className="contract-notice-icon" size={13} aria-label="Unread contract updates" />}
              </button>
            </div>
          </div>
        </div>
      )}
      {tab === 'Task board' && (
        <>
          <SprintLifecyclePanel
            key={`${project.id}-${sprintRevision}`}
            project={project}
            authUser={authUser}
            teams={teamGroups}
            contractApproved={contractApproved}
            contractLockMessage={contractLockMessage}
            notify={notify}
            onChanged={() => setSprintRevision((value) => value + 1)}
          />
          <Board
            key={`${project.id}-${sprintRevision}`}
            project={project}
            contractApproved={contractApproved}
            contractLockMessage={contractLockMessage}
            tasks={workflowTasks}
            changeTaskStatus={changeTaskStatus}
            saveTaskPosition={saveTaskPosition}
            saveTaskWorkflow={saveTaskWorkflow}
            projectSteps={project.steps || []}
            setSelectedTask={setSelectedTask}
            setModal={setModal}
            notify={notify}
            onSprintChanged={() => setSprintRevision((value) => value + 1)}
          />
        </>
      )}
      {tab === 'Teams' && (
        <TeamsView
          groups={teamGroups}
          apiPeople={apiPeople}
          authUser={authUser}
          projectOwnerId={project.ownerUserId}
          openProfile={openProfile}
          onRemove={removeTeamMember}
          onAdd={addTeamMember}
          UserSearchPicker={UserSearchPicker}
        />
      )}
      {tab === 'Charts' && (
        <>
          <ProjectCharts
            project={project}
            tasks={workflowTasks}
            apiPeople={apiPeople}
            readOnly={role === 'Client'}
          />
          <ProjectContributionChart tasks={workflowTasks} apiPeople={apiPeople} />
        </>
      )}
      {tab === 'Activity' && (
        <div className="panel activity-panel">
          <ActivityFeed authUser={authUser} projectId={project.serverId} />
        </div>
      )}
    </>
  );
}

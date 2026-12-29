import { CancellationFields } from '../projects/CancellationFields';
import { ProjectFields } from '../projects/ProjectFields';
import { TaskFields } from '../tasks/TaskFields';
import { ContractFields } from '../contracts/ContractFields';
import { ScopeFields } from '../tasks/ScopeFields';
import { useEffect, useState } from 'react';
import { defaultProjectSteps } from '../data/projectSteps';
import { workspaceRequest } from '../api/workspaceRequest';
import { ArrowRight, Check, Paperclip, Plus, Sparkles, X } from 'lucide-react';
import { StepsEditor } from '../projects/StepsEditor';
import { UserSearchPicker } from '../people/UserSearchPicker';
import { ProjectTeamProposal } from '../teams/ProjectTeamProposal';

// Render the requested project, team, task, or contract workflow form.
export function Modal({
  role,
  authUser,
  type,
  apiPeople = [],
  projectTeams = [],
  projectList = [],
  setActiveProject,
  postProjectRequest,
  uploadContract,
  saveProjectTeams,
  close,
  addTask,
  createProject,
  updateProjectSteps,
  cancelProject,
  activeProject,
  notify,
}) {
  const [file, setFile] = useState(null);
  const [previewClient, setPreviewClient] = useState('');
  const [contractProject, setContractProject] = useState(activeProject || null);
  const [busy, setBusy] = useState(false);
  const stage = 'Planning';
  const [projectSteps, setProjectSteps] = useState(
    type === 'steps' ? activeProject.steps || defaultProjectSteps : defaultProjectSteps,
  );
  const [step, setStep] = useState(1);
  const [projectData, setProjectData] = useState(null);
  const [proposal, setProposal] = useState([
    { key: 'initial-team', name: 'Delivery', lead: null, rosterIds: [] },
  ]);
  const [rosters, setRosters] = useState([]);
  const [suggesting, setSuggesting] = useState(false);
  const [ownerMode, setOwnerMode] = useState('request');
  const [selectedOwner, setSelectedOwner] = useState(() =>
    authUser?.role === 'employee' ? authUser : null,
  );
  const [selectedClient, setSelectedClient] = useState(null);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [selectedAssignee, setSelectedAssignee] = useState(null);
  const [availableTeams, setAvailableTeams] = useState(projectTeams || []);
  const [sprintOptions, setSprintOptions] = useState([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  useEffect(() => {
    setAvailableTeams(projectTeams || []);
    setSprintOptions([]);
    setSelectedTeamId('');
    setSelectedAssignee(null);
    if (!['task', 'ai'].includes(type)) return;
    if (!activeProject?.serverId) {
      try {
        const saved = JSON.parse(
          localStorage.getItem(`webflow_sprints_${activeProject?.id || 'preview'}`) || '[]',
        );
        setSprintOptions(
          saved.map((sprint) => ({
            id: sprint.id,
            name: sprint.name,
            start_date: sprint.start,
            end_date: sprint.end,
          })),
        );
      } catch {}
      return;
    }
    if (!localStorage.getItem('stride_token')) return;
    const controller = new AbortController();
    setAvailableTeams([]);
    setSprintOptions([]);
    setTeamsLoading(true);
    Promise.all([
      workspaceRequest(`/projects/${activeProject.serverId}/teams`, { signal: controller.signal }),
      workspaceRequest(`/projects/${activeProject.serverId}/sprints`, { signal: controller.signal }),
    ])
      .then(([teams, sprints]) => {
        setAvailableTeams(teams);
        setSprintOptions(sprints);
      })
      .catch((error) => {
        if (!controller.signal.aborted) notify(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTeamsLoading(false);
      });
    return () => controller.abort();
  }, [type, activeProject?.id, activeProject?.serverId]);
  const isTask = type === 'task',
    isAi = type === 'ai',
    isProject = type === 'project',
    isTeams = type === 'teams',
    isSteps = type === 'steps',
    isCancel = type === 'cancel',
    isContract = type === 'contract';
  const title = isTask
    ? 'Create a task'
    : isProject
      ? 'Start a project'
      : isTeams
        ? 'Select project teams'
        : isSteps
          ? 'Edit project steps'
          : isCancel
            ? 'Request project cancellation'
            : isContract
              ? 'Upload a contract'
              : 'Draft tasks from scope';
  const showProposal = isTeams || (isProject && step === 2);
  useEffect(() => {
    if (!showProposal || !authUser) return;
    const controller = new AbortController();
    workspaceRequest('/roster-teams', { signal: controller.signal })
      .then(setRosters)
      .catch((error) => {
        if (!controller.signal.aborted) notify(error.message);
      });
    return () => controller.abort();
  }, [showProposal, authUser?.id]);

  // Suggest teams from existing rosters or available scrum masters.
  async function suggestTeams() {
    setSuggesting(true);
    try {
      if (rosters.length) {
        const suggestions = rosters.slice(0, 4);
        setProposal(
          suggestions.map((team, index) => ({
            key: crypto.randomUUID(),
            name: suggestions.some(
              (row, i) => i < index && row.name.toLowerCase() === team.name.toLowerCase(),
            )
              ? `${team.name.slice(0, 112)} (${index + 1})`
              : team.name,
            lead: { id: team.owner_id, name: team.owner_name },
            rosterIds: [team.id],
          })),
        );
      } else if (authUser) {
        const masters = await workspaceRequest('/employees?tag=scrum_master&limit=4');
        if (!masters.length) {
          notify('No active Scrum masters are available for a suggestion');
          return;
        }
        const steps = projectData?.steps || activeProject?.steps || defaultProjectSteps;
        setProposal(
          masters.slice(0, Math.min(steps.length, 4)).map((lead, index) => ({
            key: crypto.randomUUID(),
            name: typeof steps[index] === 'string' ? steps[index] : steps[index].name,
            lead,
            rosterIds: [],
          })),
        );
      } else {
        notify('Sign in to generate team suggestions');
      }
    } catch (error) {
      notify(error.message);
    } finally {
      setSuggesting(false);
    }
  }

  // Prepare the selected teams for submission.
  function selectedTeams() {
    const names = proposal.map((team) => team.name.trim());
    if (
      !names.length ||
      names.some((name) => !name) ||
      new Set(names.map((name) => name.toLowerCase())).size !== names.length
    ) {
      notify('Add at least one team and give each a unique name');
      return null;
    }
    if (proposal.some((team) => !team.lead)) {
      notify('Choose a Scrum master for each team');
      return null;
    }
    return proposal.map((team, index) => ({
      name: names[index],
      scrumMasterId: team.lead.id,
      rosterIds: team.rosterIds,
      members: [],
    }));
  }

  // Trim roadmap names and check for empty or duplicate steps.
  const cleanedSteps = () => {
    const normalized = projectSteps.map((step) => ({ ...step, name: (step.name || '').trim() }));
    const names = normalized.map((step) => step.name.toLocaleLowerCase());
    if (normalized.some((step) => !step.name) || new Set(names).size !== names.length) {
      notify('Give every project step a unique name');
      return null;
    }
    return normalized;
  };
  // Validate the active form and call the matching workspace action.
  const submit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    if (isTask) {
      if (!activeProject?.id) {
        notify('Select a project before creating a task');
        return;
      }
      const team =
        availableTeams.find((item) => String(item.id) === String(selectedTeamId)) ||
        availableTeams.find((item) => item.name === d.team);
      await addTask({
        title: d.title,
        label: team?.name || d.team,
        teamId: team?.id || (/^[0-9]+$/.test(String(selectedTeamId)) ? Number(selectedTeamId) : null),
        sprintId: d.sprintId || '',
        status: 'To do',
        priority: d.priority,
        complexity: d.complexity,
        points: Number(d.points),
        assignee: selectedAssignee?.id || null,
        description: d.description,
        due: d.due,
      });
      return;
    } else if (isTeams) {
      const teams = selectedTeams();
      if (!teams) return;
      setBusy(true);
      try {
        await saveProjectTeams(activeProject?.id, teams);
      } finally {
        setBusy(false);
      }
    } else if (isSteps) {
      const normalized = cleanedSteps();
      if (!normalized) return;
      updateProjectSteps(activeProject.id, normalized);
    } else if (isCancel) {
      cancelProject(activeProject.id, d.reason);
    } else if (isProject && step === 1) {
      const normalized = cleanedSteps();
      if (!normalized) return;
      if (role === 'Client' && ownerMode === 'specific' && !selectedOwner) {
        notify('Search and choose a product owner first');
        return;
      }
      if (role !== 'Client' && !selectedOwner) {
        notify('Search and choose a project owner first');
        return;
      }
      if (authUser && role !== 'Client' && !selectedClient) {
        notify('Search and choose the client account first');
        return;
      }
      const data = {
        ...d,
        stage,
        steps: normalized,
        clientId: selectedClient?.id,
        client:
          selectedClient?.organization_name ||
          selectedClient?.name ||
          authUser?.organization_name ||
          authUser?.name ||
          d.client,
        ownerId: selectedOwner?.id,
        owner: selectedOwner?.name,
        requestedOwnerId: ownerMode === 'specific' ? selectedOwner?.id : null,
        requestedOwner: selectedOwner?.name,
      };
      if (role === 'Client') {
        postProjectRequest({
          ...data,
          requestOnly: true,
          ownerSelection: d.ownerSelection,
          requestedOwnerId: data.requestedOwnerId,
          requestedOwner: data.requestedOwner,
          requestComment: d.requestComment,
        });
        return;
      }
      setProjectData(data);
      setStep(2);
    } else if (isProject) {
      const teams = selectedTeams();
      if (!teams) return;
      setBusy(true);
      try {
        await createProject({ ...projectData, teams });
      } finally {
        setBusy(false);
      }
    } else if (isContract) {
      if (!contractProject?.serverId) {
        notify('Choose a project for this contract');
        return;
      }
      if (!file) {
        notify('Choose a PDF contract to upload');
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        notify('PDF files must be 20 MB or smaller');
        return;
      }
      setBusy(true);
      try {
        await uploadContract(file, contractProject.serverId);
      } finally {
        setBusy(false);
      }
    } else if (isAi) {
      const scope = (d.scope || '').trim();
      if (!scope) {
        notify('Paste the project scope or deliverables to draft tasks');
        return;
      }
      let drafts;
      if (activeProject?.serverId && authUser) {
        setBusy(true);
        try {
          const result = await workspaceRequest(
            `/projects/${activeProject.serverId}/tasks/generate`,
            { method: 'POST', data: { scope } },
          );
          drafts = result.drafts || [];
        } catch (error) {
          setBusy(false);
          notify(
            error.message === 'Failed to fetch'
              ? 'Cannot reach the API. Check that Docker is running.'
              : error.message,
          );
          return;
        }
      } else {
        drafts = scope
          .split(/[\n.;]/)
          .map((x) => x.replace(/^[-*•\d.) ]+/, '').trim())
          .filter((x) => x.length > 2)
          .slice(0, 12)
          .map((title) => ({
            title,
            description: 'Local scope draft. Review and refine before delivery.',
            ai_generated: false,
            source: 'local',
          }));
      }
      if (!drafts.length) {
        setBusy(false);
        notify('Add clear deliverables, one per line, so tasks can be drafted');
        return;
      }
      const team = availableTeams.find((item) => String(item.id) === String(selectedTeamId));
      for (let index = 0; index < drafts.length; index++) {
        const draft = drafts[index];
        const chosenSprint =
          d.sprintId === 'all' ? sprintOptions[index % sprintOptions.length]?.id : d.sprintId;
        const saved = await addTask({
          title: draft.title.slice(0, 200),
          label: team?.name || 'Unassigned',
          teamId: team?.id || null,
          status: 'To do',
          priority: index < 2 ? 'High' : 'Medium',
          complexity: index < 2 ? 'Complex' : 'Standard',
          points: index < 2 ? 5 : 3,
          description:
            draft.description || 'Local scope draft. Review and refine before delivery.',
          due: 'TBD',
          sprintId: chosenSprint || '',
          aiGenerated: Boolean(draft.ai_generated),
          batch: true,
        });
        if (saved === false) {
          setBusy(false);
          return;
        }
      }
      setBusy(false);
      close();
      notify(
        `${drafts.length} task drafts added${d.sprintId ? ' to the selected sprint plan' : ' to the backlog'} for review`,
      );
    } else {
      close();
      notify('Nothing to generate');
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`modal-card ${isProject && role === 'Client' ? 'client-request-modal' : ''}`}>
        <div className="modal-heading">
          <div>
            <span className="modal-eyebrow">
              {isTask
                ? 'TASK MANAGEMENT'
                : isProject
                  ? role === 'Client'
                    ? 'NEW CLIENT REQUEST'
                    : `NEW CLIENT ENGAGEMENT · STEP ${step} OF 2`
                  : isTeams
                    ? 'PROJECT TEAM SETUP'
                    : isSteps
                      ? 'PROJECT DELIVERY PLAN'
                      : isCancel
                        ? 'REQUEST REVIEW'
                        : isContract
                          ? 'CONTRACTS & APPROVAL'
                          : 'LOCAL SCOPE DRAFTS'}
            </span>
            <h2>{title}</h2>
            <p>
              {isTask
                ? 'Add clear work for your project team.'
                : isProject
                  ? step === 1
                    ? role === 'Client'
                      ? 'Share your request with a product owner. Team setup starts after they accept.'
                      : 'Choose a client, owner, and delivery target.'
                    : 'Choose one or more teams. Each needs a scrum master.'
                  : isTeams
                    ? 'Choose one or more teams and assign a tagged scrum master to each.'
                    : isSteps
                      ? 'Add, rename, reorder, or remove steps to fit this project.'
                      : isCancel
                        ? 'Tell the admin why you need to cancel. Your project stays active until the request is reviewed.'
                        : isContract
                          ? role === 'Client'
                            ? 'You may upload a proposed PDF, but the project owner will send the agreement required to start work.'
                            : role === 'Employee'
                              ? 'Send this project’s agreement to the client for admin review and signatures.'
                              : 'Upload the agreement for this specific project for review and signatures.'
                          : 'Create local task suggestions from project deliverables. Review them before work starts.'}
            </p>
          </div>
          <button className="icon-plain" onClick={close}>
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          {isSteps && <StepsEditor steps={projectSteps} setSteps={setProjectSteps} />}
          {isCancel && <CancellationFields />}
          {isProject && step === 1 && (
            <ProjectFields
              authUser={authUser}
              role={role}
              selectedClient={selectedClient}
              setSelectedClient={setSelectedClient}
              previewClient={previewClient}
              setPreviewClient={setPreviewClient}
              ownerMode={ownerMode}
              setOwnerMode={setOwnerMode}
              selectedOwner={selectedOwner}
              setSelectedOwner={setSelectedOwner}
              projectSteps={projectSteps}
              setProjectSteps={setProjectSteps}
            />
          )}
          {showProposal && (
            <ProjectTeamProposal
              teams={proposal}
              setTeams={setProposal}
              rosters={rosters}
              picker={UserSearchPicker}
            />
          )}
          {isTask && (
            <TaskFields
              selectedTeamId={selectedTeamId}
              setSelectedTeamId={setSelectedTeamId}
              setSelectedAssignee={setSelectedAssignee}
              availableTeams={availableTeams}
              sprintOptions={sprintOptions}
              selectedAssignee={selectedAssignee}
            />
          )}
          {isContract && (
            <ContractFields
              projectList={projectList}
              contractProject={contractProject}
              setContractProject={setContractProject}
              setFile={setFile}
              file={file}
            />
          )}
          {isAi && (
            <ScopeFields
              selectedTeamId={selectedTeamId}
              setSelectedTeamId={setSelectedTeamId}
              availableTeams={availableTeams}
              sprintOptions={sprintOptions}
            />
          )}
          <div className="modal-footer">
            {isProject && step === 2 && (
              <button type="button" className="secondary-button" onClick={() => setStep(1)}>
                ← Back
              </button>
            )}
            <button type="button" className="secondary-button" onClick={close}>
              Cancel
            </button>
            {showProposal && (
              <button
                type="button"
                className="secondary-button"
                disabled={busy || suggesting}
                onClick={suggestTeams}
              >
                <Sparkles size={15} /> {suggesting ? 'Generating…' : 'Generate suggestion'}
              </button>
            )}
            <button
              className="primary-button"
              type="submit"
              disabled={
                busy ||
                suggesting ||
                ((isTask || isAi) && teamsLoading) ||
                (isContract && !contractProject?.serverId)
              }
            >
              {busy ? (
                isAi ? (
                  'Drafting…'
                ) : isContract ? (
                  'Uploading…'
                ) : (
                  'Submitting…'
                )
              ) : isSteps ? (
                <>
                  Save steps <Check size={15} />
                </>
              ) : isCancel ? (
                <>
                  Send request <ArrowRight size={15} />
                </>
              ) : isTask ? (
                <>
                  <Plus size={15} /> Create task
                </>
              ) : isProject ? (
                <>
                  <ArrowRight size={15} />
                  {step === 1
                    ? role === 'Client'
                      ? 'Submit request'
                      : 'Continue to teams'
                    : 'Submit selected'}
                </>
              ) : isContract ? (
                <>
                  <Paperclip size={15} /> {role === 'Employee' ? 'Send for review' : 'Upload for review'}
                </>
              ) : isTeams ? (
                <>
                  Submit selected <ArrowRight size={15} />
                </>
              ) : (
                <>
                  <Sparkles size={15} /> Generate suggestions
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

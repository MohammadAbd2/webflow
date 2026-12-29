import { useStoredState } from './hooks/useStoredState';
import { Welcome } from './dashboard/Welcome';
import DocumentationPage from './DocumentationPage';
import LandingPage from './LandingPage';
import EmptyState from './components/EmptyState';
import AccountCounts from './AccountCounts';
import AdminReports from './AdminReports';
import { useEffect, useState } from 'react';
import { seedProjects, seedTasks } from './data/preview';
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import { Check, LockKeyhole } from 'lucide-react';
import { profileActions } from './actions/profileActions';
import { projectActions } from './actions/projectActions';
import { requestActions } from './actions/requestActions';
import { useAuthentication } from './hooks/useAuthentication';
import { useTaskActions } from './hooks/useTaskActions';
import { useApprovalActions } from './hooks/useApprovalActions';
import { LoginModal } from './account/LoginModal';
import { Sidebar } from './layout/Sidebar';
import { Topbar } from './layout/Topbar';
import { ClientOverview } from './dashboard/ClientOverview';
import { EmployeeOverview } from './dashboard/EmployeeOverview';
import { AdminOverview } from './dashboard/AdminOverview';
import { ProjectWorkspace } from './projects/ProjectWorkspace';
import { ProjectsPage } from './projects/ProjectsPage';
import { Approvals } from './admin/Approvals';
import { TeamReview } from './teams/TeamReview';
import { RosterInvitations } from './teams/RosterInvitations';
import { ScrumTeams } from './teams/ScrumTeams';
import { UserSearchPicker } from './people/UserSearchPicker';
import { TaskQueue } from './tasks/TaskQueue';
import { Contracts } from './contracts/Contracts';
import { PeoplePage } from './admin/PeoplePage';
import { AdminExperienceControls } from './admin/AdminExperienceControls';
import { PeopleDirectory } from './people/PeopleDirectory';
import { AdminRequests } from './requests/AdminRequests';
import { ClientRequests } from './requests/ClientRequests';
import { Messages } from './messages/Messages';
import { Growth } from './account/Growth';
import { SettingsPage } from './account/SettingsPage';
import { Modal } from './components/Modal';
import { EmployeeProfile } from './people/EmployeeProfile';
import { TaskDetail } from './tasks/TaskDetail';

// Own the signed-in workspace state and connect each view to its data actions.
function App() {
  const { authUser, setAuthUser, role, setRole, signIn, signOut } = useAuthentication();
  const [view, setView] = useState('Overview');
  const [activeProject, setActiveProject] = useState(1);
  const [projects, setProjects] = useStoredState('webflow_projects', seedProjects);
  const [projectTeams, setProjectTeams] = useStoredState('webflow_project_teams', {});
  const [tasks, setTasks] = useStoredState('webflow_tasks', seedTasks);
  const [contractFiles, setContractFiles] = useState([]);
  const [contractProjectId, setContractProjectId] = useState(null);
  const [notificationItems, setNotificationItems] = useState([]);
  const [cancellationRequests, setCancellationRequests] = useState([]);
  const [apiRequests, setApiRequests] = useState([]);
  const [apiProjects, setApiProjects] = useState([]);
  const [apiPeople, setApiPeople] = useState([]);
  const [accountTotals, setAccountTotals] = useState(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(() => Boolean(authUser));
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceReloadKey, setWorkspaceReloadKey] = useState(0);
  const [modal, setModal] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);
  const [messageTargetId, setMessageTargetId] = useState(null);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('webflow_theme') || 'dark');
  const [mobileNav, setMobileNav] = useState(false);
  const [landingRegister, setLandingRegister] = useState(false);
  const [invites, setInvites] = useState([
    {
      id: 1,
      project: 'Website redesign',
      team: 'Product design',
      owner: 'Jordan Davis',
      due: 'Jun 18',
      role: 'UI designer',
    },
    {
      id: 2,
      project: 'Customer portal',
      team: 'Frontend',
      owner: 'Jordan Davis',
      due: 'Jun 20',
      role: 'Frontend developer',
    },
  ]);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [invitationsError, setInvitationsError] = useState('');
  const [seenApprovalKeys, setSeenApprovalKeys] = useState([]);
  // Apply the theme to the whole page and remember it for the next visit.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('webflow_theme', theme);
  }, [theme]);
  // Keep the list of seen approvals separate for each administrator.
  useEffect(() => {
    if (!authUser?.id) {
      setSeenApprovalKeys([]);
      return;
    }
    try {
      const stored = JSON.parse(
        localStorage.getItem(`webflow_seen_admin_approvals_${authUser.id}`) || '[]',
      );
      setSeenApprovalKeys(Array.isArray(stored) ? stored : []);
    } catch {
      setSeenApprovalKeys([]);
    }
  }, [authUser?.id]);
  // Open a shared task link once its task becomes available.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('task');
    const linked = tasks.find((t) => String(t.id) === id);
    if (linked) setSelectedTask(linked);
  }, [tasks]);

  // Show a short confirmation or error above the current screen.
  const notify = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(''), 2800);
  };
  const clearWorkspaceState = () => {
    setApiPeople([]);
    setAccountTotals(null);
    setApiProjects([]);
    setApiRequests([]);
    setProjectTeams({});
    setTasks([]);
    setContractFiles([]);
    setCancellationRequests([]);
    setInvites([]);
    setSelectedTask(null);
  };
  useWorkspaceSync({
    authUser,
    setApiPeople,
    setAccountTotals,
    setApiProjects,
    setWorkspaceLoading,
    setWorkspaceError,
    workspaceReloadKey,
    setApiRequests,
    setAuthUser,
    view,
    setInvites,
    setInvitationsLoading,
    setInvitationsError,
    notify,
    apiProjects,
    setContractFiles,
    setCancellationRequests,
    setProjectTeams,
    setProjects,
    apiPeople,
    setActiveProject,
    setRole,
    setTasks,
  });
  const project =
    projects.find((p) => String(p.id) === String(activeProject)) || (authUser ? undefined : projects[0]);
  const workspaceTeams =
    projectTeams[activeProject]?.map((t) => ({
      id: t.id,
      projectId: project?.serverId,
      name: t.name,
      lead: t.scrumMasterId,
      members: t.members,
      color:
        t.name === 'Product design'
          ? 'rose'
          : t.name === 'Backend'
            ? 'amber'
            : t.name === 'Frontend'
              ? 'blue'
              : 'mint',
    })) || [];
  const canStartProject =
    !authUser || authUser.role !== 'employee' || authUser.tags?.includes('product_owner');

  const approvalKeys =
    role === 'Admin'
      ? [
          ...apiProjects
            .filter((item) => item.setup_status === 'pending_admin_review')
            .map((item) => `project:${item.id}`),
          ...contractFiles
            .filter((item) => ['pending_admin_review', 'amendment_requested'].includes(item.status))
            .map((item) => `contract:${item.id}`),
          ...cancellationRequests.map((item) => `cancellation:${item.id}`),
        ]
      : [];
  const approvalCount = approvalKeys.length;
  const unreadApprovalCount = approvalKeys.filter((key) => !seenApprovalKeys.includes(key)).length;
  const unreadContractNotifications = notificationItems.filter(
    (item) => item.kind === 'contract' && !item.read,
  );
  const unreadContractProjectIds = new Set(
    unreadContractNotifications
      .map((item) => {
        const projectId = item.target?.match(/^\/projects\/(\d+)/)?.[1];
        if (projectId) return projectId;
        const contractId = item.target?.match(/^\/admin\/contracts\/(\d+)/)?.[1];
        return contractFiles.find((contract) => String(contract.id) === contractId)?.project_id;
      })
      .filter(Boolean),
  );
  const allVisibleTasks = tasks.filter(
    (t) =>
      t.project === activeProject &&
      (role !== 'Employee' ||
        authUser?.tags?.some((tag) => ['scrum_master', 'product_owner'].includes(tag)) ||
        String(t.assignee) === String(authUser?.id)),
  );
  const myTasks = tasks.filter(
    (task) =>
      (!authUser || String(task.assignee) === String(authUser.id)) &&
      (authUser ? !!task.serverId : task.project === activeProject),
  );
  const selectedTaskProject = projects.find((item) => item.id === selectedTask?.project);
  const selectedTaskTeams = projectTeams[selectedTask?.project] || [];
  const canManageSelectedTask =
    !authUser ||
    authUser.role === 'admin' ||
    (authUser.role === 'employee' &&
      ((String(selectedTaskProject?.ownerUserId) === String(authUser.id) &&
        authUser.tags?.includes('product_owner')) ||
        (authUser.tags?.includes('scrum_master') &&
          selectedTaskTeams.some(
            (team) => String(team.scrumMasterId ?? team.lead) === String(authUser.id),
          ))));
  const canEditSelectedTask =
    canManageSelectedTask ||
    (authUser?.role === 'employee' && String(selectedTask?.assignee) === String(authUser.id));

  // Change screens and record which approvals the administrator has seen.
  const switchView = (v) => {
    if (v === 'Approvals' && authUser?.role === 'admin') {
      const key = `webflow_seen_admin_approvals_${authUser.id}`;
      let stored = [];
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(parsed)) stored = parsed;
      } catch {}
      const seen = [...new Set([...stored, ...approvalKeys])];
      localStorage.setItem(key, JSON.stringify(seen));
      setSeenApprovalKeys(seen);
    }
    if (v === 'Contracts') setContractProjectId(null);
    setView(v);
    setMobileNav(false);
    setSelectedTask(null);
    if (v === 'My tasks' && role === 'Employee') setActiveProject(null);
  };

  // Open the contract list with the selected project's contracts only.
  const openProjectContracts = (projectId) => {
    const selectedProject = projects.find((item) => String(item.serverId) === String(projectId));
    if (selectedProject) setActiveProject(selectedProject.id);
    else setActiveProject(`api-project-${projectId}`);
    setContractProjectId(projectId);
    setView('Contracts');
    setMobileNav(false);
    setSelectedTask(null);
  };

  // Open the linked project or switch to the named workspace screen.
  const navigateNotification = (target) => {
    const messageId = target.match(/^\/messages\/(\d+)$/)?.[1];
    if (messageId) {
      setMessageTargetId(Number(messageId));
      switchView('Messages');
      return;
    }
    if (target === '/project-requests') {
      switchView('Client requests');
      return;
    }
    if (target === '/invitations') {
      switchView('Invitations');
      return;
    }
    if (target === '/roster-teams') {
      switchView('Teams');
      return;
    }
    if (target === '/team-review') {
      switchView('Team review');
      return;
    }
    if (target.startsWith('/admin/')) {
      const contractId = target.match(/^\/admin\/contracts\/(\d+)/)?.[1];
      const contract = contractFiles.find((item) => String(item.id) === contractId);
      if (contract?.project_id) {
        openProjectContracts(contract.project_id);
        return;
      }
      switchView(target.includes('/contracts/') ? 'Contracts' : 'Approvals');
      return;
    }
    const projectMatch = target.match(/^\/projects\/(\d+)(?:\/.*)?$/);
    const projectId = projectMatch?.[1];
    if (projectId) {
      if (target.includes('/contracts')) {
        openProjectContracts(projectId);
        return;
      }
      const selectedProject = projects.find((item) => String(item.serverId) === projectId);
      setActiveProject(selectedProject?.id || `api-project-${projectId}`);
      switchView('Project workspace');
      return;
    }
    switchView(target.startsWith('/') ? 'Overview' : target);
  };
  const {
    saveTaskPosition,
    changeTaskStatus,
    updateTask,
    saveTaskWorkflow,
    addTask,
    deleteTask,
    duplicateTask,
  } = useTaskActions({
    notify,
    authUser,
    apiPeople,
    projectTeams,
    setTasks,
    setSelectedTask,
    projects,
    activeProject,
    setModal,
    tasks,
  });
  const { saveEmployeeRating, saveEmployeeProfile, saveProfilePhoto } = profileActions({
    setApiPeople,
    authUser,
    setAuthUser,
    notify,
  });
  const {
    openContract,
    reviewContract,
    signContract,
    requestAmendment,
    reviewCancellation,
    uploadContract,
    removeTeamMember,
    addTeamMember,
    saveProjectTeams,
    reviewTeam,
    inviteAction,
    markApproved,
  } = useApprovalActions({
    contractOptions: {
      setContractFiles,
      notify,
      authUser,
      setCancellationRequests,
      setProjects,
      cancellationRequests,
      projects,
      setModal,
    },
    teamOptions: {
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
    },
  });
  const { createProject, updateProjectSteps, cancelProject, changeProjectCompletion } = projectActions({
    authUser,
    notify,
    setApiProjects,
    setActiveProject,
    setModal,
    switchView,
    setProjects,
    setProjectTeams,
    projects,
  });
  const { postProjectRequest, addRemoteRequestComment, acceptRemoteRequest } = requestActions({
    setApiRequests,
    authUser,
    createProject,
    notify,
    setModal,
    switchView,
    setApiProjects,
    setProjects,
    setProjectTeams,
    setActiveProject,
  });
  // Open the account form in the mode selected on the public page.
  function openLogin(register = false) {
    setLandingRegister(register);
    setModal('login');
  }
  // Switch the theme across both the public pages and the workspace.
  function toggleTheme() {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  }
  const loginDialog = modal === 'login' && (
    <LoginModal
      key={landingRegister ? 'register' : 'login'}
      initialRegister={!authUser && landingRegister}
      close={() => setModal('')}
      authUser={authUser}
      onSettings={() => {
        setModal('');
        switchView('Settings');
      }}
      onLogin={(user) => {
        setWorkspaceLoading(true);
        setWorkspaceError('');
        clearWorkspaceState();
        setProjects([]);
        signIn(user, { notify, switchView, setModal });
      }}
      onLogout={() => {
        signOut({ notify, setModal, setView });
        clearWorkspaceState();
        setProjects(seedProjects);
        setTasks(seedTasks);
        setWorkspaceLoading(false);
        setWorkspaceError('');
      }}
    />
  );
  if (location.pathname === '/documentation')
    return (
      <>
        <DocumentationPage
          theme={theme}
          toggleTheme={toggleTheme}
          onSignIn={() => {
            if (authUser) {
              history.replaceState(null, '', '/');
              setView('Overview');
            } else openLogin();
          }}
        />
        {!authUser && loginDialog}
      </>
    );
  if (!authUser)
    return (
      <>
        <LandingPage
          theme={theme}
          toggleTheme={toggleTheme}
          onSignIn={() => openLogin()}
          onCreateAccount={() => openLogin(true)}
        />
        {loginDialog}
      </>
    );
  if (workspaceLoading)
    return (
      <main className={`app-shell ${theme === 'dark' ? 'dark-theme' : ''}`}>
        <p className="activity-empty" role="status">Loading your secure workspace…</p>
      </main>
    );
  return (
    <div className={`app-shell ${theme === 'dark' ? 'dark-theme' : ''}`}>
      <Sidebar
        mobileNav={mobileNav}
        setMobileNav={setMobileNav}
        authUser={authUser}
        role={role}
        setRole={setRole}
        setView={setView}

        view={view}
        switchView={switchView}
        unreadApprovalCount={unreadApprovalCount}
        unreadContractCount={unreadContractNotifications.length}
        invites={invites}
      />{' '}
      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} />}
      <main className="main-area">
        <Topbar
          setMobileNav={setMobileNav}
          view={view}
          switchView={switchView}
          theme={theme}
          toggleTheme={toggleTheme}
          navigateNotification={navigateNotification}
          authUser={authUser}
          setModal={setModal}
          onNotificationsChange={setNotificationItems}
        />{' '}
        <div className="page-content">
          {workspaceLoading && !projects.length && (
            <p className="activity-empty" role="status">Loading your workspace…</p>
          )}
          {workspaceError && (
            <div className="auth-error" role="alert">
              {workspaceError}{' '}
              <button
                className="text-button"
                onClick={() => setWorkspaceReloadKey((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {view === 'Overview' && (
            <>
              <Welcome
                role={role}
                authUser={authUser}
                canStartProject={canStartProject}
                setModal={setModal}
              />
              {role === 'Client' ? (
                <ClientOverview
                  projects={projects}
                  projectTeams={projectTeams}
                  apiPeople={apiPeople}
                  tasks={authUser ? tasks.filter((task) => task.serverId) : allVisibleTasks}
                  setActiveProject={setActiveProject}
                  setView={switchView}
                  setModal={setModal}
                />
              ) : role === 'Employee' ? (
                <EmployeeOverview
                  invites={invites}
                  inviteAction={inviteAction}
                  invitationsLoading={invitationsLoading}
                  invitationsError={invitationsError}
                  tasks={myTasks}
                  setView={switchView}
                  setSelectedTask={setSelectedTask}
                  authUser={authUser}
                />
              ) : (
                <AdminOverview
                  switchView={switchView}
                  projects={projects}
                  apiPeople={apiPeople}
                  accountTotals={accountTotals}
                  approvalCount={approvalCount}
                  authUser={authUser}
                  workspaceLoading={workspaceLoading}
                  workspaceError={workspaceError}
                  tasks={tasks}
                  setActiveProject={setActiveProject}
                  canStartProject={canStartProject}
                  setModal={setModal}
                  contractFiles={contractFiles}
                  cancellationRequests={cancellationRequests}
                />
              )}
            </>
          )}{' '}
          {view === 'Project workspace' && project && (
            <ProjectWorkspace
              key={project.id}
              project={project}
              role={role}
              authUser={authUser}
              apiPeople={apiPeople}
              saveRating={saveEmployeeRating}
              openProfile={setSelectedProfile}
              changeProjectCompletion={changeProjectCompletion}
              changeTaskStatus={changeTaskStatus}
              saveTaskPosition={saveTaskPosition}
              saveTaskWorkflow={saveTaskWorkflow}
              removeTeamMember={removeTeamMember}
              addTeamMember={addTeamMember}
              UserSearchPicker={UserSearchPicker}
              hasContractNotification={unreadContractProjectIds.has(String(project.serverId))}
              projectContracts={contractFiles.filter(
                (contract) => String(contract.project_id) === String(project.serverId),
              )}
              tasks={allVisibleTasks}
              workflowTasks={tasks.filter((task) => task.project === activeProject)}
              teamGroups={workspaceTeams}
              setView={() => openProjectContracts(project.serverId)}
              setModal={setModal}
              setSelectedTask={setSelectedTask}
              notify={notify}
            />
          )}
          {view === 'Projects' || view === 'My projects' ? (
            <ProjectsPage
              role={role}
              canStartProject={canStartProject}
              projects={projects}
              projectTeams={projectTeams}
              apiPeople={apiPeople}
              setActiveProject={setActiveProject}
              setView={switchView}
              setModal={setModal}
            />
          ) : null}
          {view === 'Approvals' && (
            <Approvals
              projects={projects}
              projectTeams={projectTeams}
              markApproved={markApproved}
              onApproved={(row) =>
                setApiProjects((old) =>
                  old.map((project) => (project.id === row.id ? { ...project, ...row } : project)),
                )
              }
              notify={notify}
              cancellationRequests={cancellationRequests}
              reviewCancellation={reviewCancellation}
              contracts={contractFiles}
              reviewContract={reviewContract}
              openContract={openContract}
              live={!!authUser}
            />
          )}
          {view === 'Team review' && (
            <TeamReview
              projects={projects}
              projectTeams={projectTeams}
              reviewTeam={reviewTeam}
              authUser={authUser}
              apiPeople={apiPeople}
              role={role}
              notify={notify}
              refreshTeams={(id, rows) => setProjectTeams((old) => ({ ...old, [id]: rows }))}
            />
          )}
          {view === 'Team review' &&
            role === 'Employee' &&
            authUser &&
            !authUser.tags?.some((tag) => ['scrum_master', 'product_owner'].includes(tag)) && (
              <EmptyState
                icon={LockKeyhole}
                title="Team review access required"
                text="A scrum master or project owner tag is needed to review team proposals."
              />
            )}
          {view === 'Invitations' && authUser?.role === 'employee' && (
            <RosterInvitations notify={notify} />
          )}
          {view === 'Teams' &&
            authUser?.role === 'employee' &&
            authUser.tags?.includes('scrum_master') && (
              <ScrumTeams picker={UserSearchPicker} notify={notify} />
            )}
          {view === 'Invitations' && (
            <EmployeeOverview
              invites={invites}
              inviteAction={inviteAction}
              invitationsLoading={invitationsLoading}
              invitationsError={invitationsError}
              tasks={myTasks}
              setView={switchView}
              authUser={authUser}
            />
          )}
          {view === 'Task queue' || view === 'My tasks' ? (
            <TaskQueue
              key={activeProject ?? 'none'}
              project={activeProject === null ? undefined : project}
              projects={projects}
              setActiveProject={setActiveProject}
              apiPeople={apiPeople}
              authUser={authUser}
              projectTeams={projectTeams}
              tasks={allVisibleTasks}
              setSelectedTask={setSelectedTask}
              setModal={setModal}
              role={role}
              setTasks={setTasks}
              notify={notify}
            />
          ) : null}
          {view === 'Contracts' && (
            <Contracts
              projects={projects}
              contracts={contractFiles}
              activeProjectId={contractProjectId}
              setActiveProject={(projectId) => {
                const selectedProject = projects.find((item) => String(item.id) === String(projectId));
                setActiveProject(projectId);
                setContractProjectId(selectedProject?.serverId ?? null);
              }}
              setContractProjectId={setContractProjectId}
              onBackToProject={() => switchView('Project workspace')}
              onContractUpdated={(updated) =>
                setContractFiles((current) =>
                  current.map((contract) =>
                    String(contract.id) === String(updated.id) ? { ...contract, ...updated } : contract,
                  ),
                )
              }
              setModal={setModal}
              notify={notify}
              role={role}
              authUser={authUser}
              live={!!authUser}
              reviewContract={reviewContract}
              signContract={signContract}
              requestAmendment={requestAmendment}
              openContract={openContract}
            />
          )}
          {view === 'People & teams' && !authUser && (
            <EmptyState
              icon={LockKeyhole}
              title="Administrator sign-in required"
              text="Sign in to manage accounts, role tags, access, and project reviews."
            />
          )}
          {view === 'People & teams' && authUser?.role === 'admin' && (
            <>
              <AccountCounts />
              <PeoplePage setView={switchView} notify={notify} />
              <AdminExperienceControls notify={notify} />
            </>
          )}
          {view === 'People directory' && (
            <PeopleDirectory role={role} apiPeople={apiPeople} openProfile={setSelectedProfile} />
          )}
          {view === 'Client requests' && authUser?.role === 'admin' && (
            <AdminRequests
              notify={notify}
              openProject={(id) => navigateNotification(`/projects/${id}`)}
            />
          )}
          {view === 'Client requests' &&
            (role === 'Client' ||
              (role === 'Employee' && (!authUser || authUser.tags?.includes('product_owner')))) && (
              <ClientRequests
                projects={projects}
                setProjects={setProjects}
                setActiveProject={setActiveProject}
                setModal={setModal}
                role={role}
                authUser={authUser}
                apiRequests={apiRequests}
                onRemoteComment={addRemoteRequestComment}
                onRemoteAccept={acceptRemoteRequest}
                notify={notify}
              />
            )}
          {view === 'Client requests' &&
            role === 'Employee' &&
            authUser &&
            !authUser.tags?.includes('product_owner') && (
              <EmptyState
                icon={LockKeyhole}
                title="Product owner access required"
                text="Only employees tagged as product owners can respond to client requests. Contact an admin to request this tag."
              />
            )}
          {view === 'Reports' && <AdminReports />}
          {view === 'Messages' &&
            (authUser ? (
              <Messages
                key={authUser.id}
                authUser={authUser}
                notify={notify}
                initialConversationId={messageTargetId}
              />
            ) : (
              <div className="panel settings-content guest-messages">
                <EmptyState
                  icon={LockKeyhole}
                  title="Sign in to use the message center"
                  text="Sign in to find workspace members and contact support."
                />
                <button className="primary-button" onClick={() => setModal('login')}>
                  Sign in
                </button>
              </div>
            ))}
          {view === 'My growth' && <Growth authUser={authUser} tasks={myTasks} />}
          {view === 'Settings' && (
            <SettingsPage
              saveProfilePhoto={saveProfilePhoto}
              key={authUser?.id ?? 'guest'}
              role={role}
              authUser={authUser}
              onSignIn={() => setModal('login')}
              onSave={(user) => {
                setAuthUser(user);
                localStorage.setItem('stride_user', JSON.stringify(user));
              }}
            />
          )}
        </div>
      </main>
      {loginDialog}
      {modal && modal !== 'login' && (
        <Modal
          role={role}
          authUser={authUser}
          type={modal}
          apiPeople={apiPeople}
          projectTeams={projectTeams[activeProject] || []}
          projectList={projects}
          setActiveProject={setActiveProject}
          postProjectRequest={postProjectRequest}
          uploadContract={uploadContract}
          saveProjectTeams={saveProjectTeams}
          close={() => setModal('')}
          addTask={addTask}
          createProject={createProject}
          updateProjectSteps={updateProjectSteps}
          cancelProject={cancelProject}
          activeProject={project}
          notify={notify}
        />
      )}
      {selectedProfile && (
        <EmployeeProfile
          saveProfilePhoto={saveProfilePhoto}
          role={role}
          authUser={authUser}
          apiPeople={apiPeople}
          id={selectedProfile}
          close={() => setSelectedProfile(null)}
          onContact={() => switchView('Messages')}
          saveProfile={saveEmployeeProfile}
          notify={notify}
        />
      )}
      {selectedTask && (
        <TaskDetail
          key={selectedTask.id}
          task={selectedTask}
          close={() => setSelectedTask(null)}
          setTasks={setTasks}
          tasks={tasks}
          notify={notify}
          changeStatus={changeTaskStatus}
          updateTask={updateTask}
          duplicateTask={duplicateTask}
          deleteTask={deleteTask}
          authUser={authUser}
          apiPeople={apiPeople}
          availableTeams={projectTeams[selectedTask.project] || []}
          canEdit={canEditSelectedTask}
          canManage={canManageSelectedTask}
        />
      )}
      {notice && (
        <div className="toast">
          <span>
            <Check size={15} />
          </span>
          <b>{notice}</b>
        </div>
      )}
    </div>
  );
}

export default App;

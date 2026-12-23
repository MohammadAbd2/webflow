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
  const [cancellationRequests, setCancellationRequests] = useState([]);
  const [apiRequests, setApiRequests] = useState([]);
  const [apiProjects, setApiProjects] = useState([]);
  const [apiPeople, setApiPeople] = useState([]);
  const [modal, setModal] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);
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
  useWorkspaceSync({
    authUser,
    setApiPeople,
    setApiProjects,
    setApiRequests,
    setAuthUser,
    view,
    setInvites,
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
            .filter((item) =>
              ['pending_admin_review', 'pending_team_review'].includes(item.setup_status),
            )
            .map((item) => `project:${item.id}`),
          ...contractFiles
            .filter((item) => ['pending_admin_review', 'amendment_requested'].includes(item.status))
            .map((item) => `contract:${item.id}`),
          ...cancellationRequests.map((item) => `cancellation:${item.id}`),
        ]
      : [];
  const approvalCount = approvalKeys.length;
  const unreadApprovalCount = approvalKeys.filter((key) => !seenApprovalKeys.includes(key)).length;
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
    setView(v);
    setMobileNav(false);
    setSelectedTask(null);
    if (v === 'My tasks' && role === 'Employee') setActiveProject(null);
  };

  // Open the linked project or switch to the named workspace screen.
  const navigateNotification = (target) => {
    const projectId = target.match(/^\/projects\/(\d+)$/)?.[1];
    if (projectId) {
      setActiveProject(`api-project-${projectId}`);
      switchView('Project workspace');
      return;
    }
    switchView(target);
  };
  const { saveTaskPosition, changeTaskStatus, updateTask, saveTaskWorkflow, addTask } = useTaskActions({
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
      onLogin={(user) => signIn(user, { notify, switchView, setModal })}
      onLogout={() => signOut({ notify, setModal, setView })}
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
        />{' '}
        <div className="page-content">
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
                  tasks={allVisibleTasks}
                  setActiveProject={setActiveProject}
                  setView={switchView}
                  setModal={setModal}
                />
              ) : role === 'Employee' ? (
                <EmployeeOverview
                  invites={invites}
                  inviteAction={inviteAction}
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
                  approvalCount={approvalCount}
                  authUser={authUser}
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
              projectContracts={contractFiles.filter(
                (contract) => String(contract.project_id) === String(project.serverId),
              )}
              tasks={allVisibleTasks}
              workflowTasks={tasks.filter((task) => task.project === activeProject)}
              teamGroups={workspaceTeams}
              setView={switchView}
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
              <Messages key={authUser.id} authUser={authUser} notify={notify} />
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
          task={selectedTask}
          close={() => setSelectedTask(null)}
          setTasks={setTasks}
          tasks={tasks}
          notify={notify}
          changeStatus={changeTaskStatus}
          updateTask={updateTask}
          apiPeople={apiPeople}
          availableTeams={projectTeams[selectedTask.project] || []}
          canEdit={
            authUser?.role === 'admin' ||
            (authUser?.role === 'employee' &&
              (authUser.tags?.some((tag) => ['product_owner', 'scrum_master'].includes(tag)) ||
                String(selectedTask.assignee) === String(authUser.id)))
          }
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

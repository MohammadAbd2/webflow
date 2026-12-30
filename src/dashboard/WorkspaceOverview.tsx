import { AdminOverview } from './AdminOverview';
import { ClientOverview } from './ClientOverview';
import { EmployeeOverview } from './EmployeeOverview';
import { Welcome } from './Welcome';

type WorkspaceOverviewProps = {
  role: string;
  authUser: Record<string, unknown> | null;
  canStartProject: boolean;
  setModal: (modal: string) => void;
  projects: Record<string, unknown>[];
  projectTeams: Record<string, Record<string, unknown>[]>;
  apiPeople: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  allVisibleTasks: Record<string, unknown>[];
  setActiveProject: (projectId: string | number | null) => void;
  switchView: (view: string) => void;
  invites: Record<string, unknown>[];
  inviteAction: (...args: unknown[]) => unknown;
  invitationsLoading: boolean;
  invitationsError: string;
  myTasks: Record<string, unknown>[];
  setSelectedTask: (task: unknown) => void;
  accountTotals: unknown;
  approvalCount: number;
  workspaceLoading: boolean;
  workspaceError: string;
  contractFiles: Record<string, unknown>[];
  cancellationRequests: Record<string, unknown>[];
};

// Compose the welcome message and the overview dashboard for the active role.
export function WorkspaceOverview({
  role,
  authUser,
  canStartProject,
  setModal,
  projects,
  projectTeams,
  apiPeople,
  tasks,
  allVisibleTasks,
  setActiveProject,
  switchView,
  invites,
  inviteAction,
  invitationsLoading,
  invitationsError,
  myTasks,
  setSelectedTask,
  accountTotals,
  approvalCount,
  workspaceLoading,
  workspaceError,
  contractFiles,
  cancellationRequests,
}: WorkspaceOverviewProps) {
  return (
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
          canStartProject={canStartProject}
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
  );
}
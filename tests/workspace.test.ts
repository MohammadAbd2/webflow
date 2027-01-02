import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Contracts } from '../src/contracts/Contracts.tsx';
import {
  getUnreadContractNotifications,
  markContractNotificationsRead,
} from '../src/notifications/notificationState.ts';
import { contractActions } from '../src/actions/contractActions.ts';
import {
  contractDisplayStatus,
  projectContractLockMessage,
  projectContractReadyForWork,
} from '../src/contracts/contractStatus.ts';
import { taskActions } from '../src/actions/taskActions.ts';
import { applyTaskTriggers } from '../src/tasks/taskTriggers.ts';
import { roadmapStageMetrics } from '../src/projects/roadmapStageMetrics.ts';
import { projectStatus } from '../src/projects/projectStatus.ts';

test('a contract with no signatures is not displayed as signed', () => {
  const html = renderToStaticMarkup(
    createElement(Contracts, {
      projects: [],
      contracts: [
        {
          id: 42,
          project_id: 7,
          project_name: 'Northstar client portal',
          filename: 'northstar-demo-agreement.pdf',
          version: 1,
          status: 'signed',
          signatures: [],
          uploaded_by: 12,
          project_client_id: 18,
          project_owner_id: 12,
        },
      ],
      activeProjectId: null,
      setActiveProject: () => {},
      setContractProjectId: () => {},
      onBackToProject: () => {},
      onContractUpdated: () => {},
      role: 'Admin',
      authUser: null,
      live: false,
      reviewContract: () => {},
      signContract: () => {},
      requestAmendment: () => {},
      notify: () => {},
      setModal: () => {},
      openContract: () => {},
    }),
  );

  assert.match(html, />unsigned<\/span>/);
  assert.match(html, /PDF · unsigned/);
});

test('only a finally approved, fully signed project contract unlocks work', () => {
  const contract = {
    status: 'approved',
    uploaded_by: 12,
    signatures: [{ user_id: 18 }, { user_id: 12 }],
    project_client_id: 18,
    project_owner_id: 12,
  };

  assert.equal(projectContractReadyForWork(contract, 18, 12), true);
  assert.equal(projectContractReadyForWork({ ...contract, signatures: [{ user_id: 12 }] }, 18, 12), false);
  const signedButAwaitingFinalApproval = { ...contract, status: 'signed' };
  assert.equal(projectContractReadyForWork(signedButAwaitingFinalApproval, 18, 12), false);
  assert.match(
    projectContractLockMessage([signedButAwaitingFinalApproval], 18, 12),
    /final approval from an administrator/,
  );
  const approvalPending = { ...contract, status: 'approved_pending_signatures' };
  assert.equal(projectContractReadyForWork(approvalPending, 18, 12), false);
  assert.equal(contractDisplayStatus(approvalPending), 'signed');
});

test('a signed client-uploaded contract explains that final admin approval is still required', () => {
  const proposal = {
    id: 7,
    version: 1,
    uploaded_by: 31,
    status: 'signed',
    signatures: [{ user_id: 8 }, { user_id: 31 }],
  };

  assert.match(projectContractLockMessage([proposal], 31, 8), /final approval from an administrator/);
});

test('admins can give final approval to a fully signed client-uploaded contract', () => {
  const html = renderToStaticMarkup(
    createElement(Contracts, {
      projects: [],
      contracts: [
        {
          id: 43,
          project_id: 7,
          project_name: 'Northstar client portal',
          filename: 'northstar-demo-agreement.pdf',
          version: 1,
          status: 'signed',
          signatures: [{ user_id: 18 }, { user_id: 12 }],
          uploaded_by: 18,
          project_client_id: 18,
          project_owner_id: 12,
        },
      ],
      activeProjectId: null,
      setActiveProject: () => {},
      setContractProjectId: () => {},
      onBackToProject: () => {},
      onContractUpdated: () => {},
      role: 'Admin',
      authUser: { role: 'admin' },
      live: false,
      reviewContract: () => {},
      signContract: () => {},
      requestAmendment: () => {},
      notify: () => {},
      setModal: () => {},
      openContract: () => {},
    }),
  );

  assert.match(html, /Approve contract/);
  assert.doesNotMatch(html, /disabled[^>]*>Approve contract<\/button>/);
});

test('admins can approve a legacy unsigned owner agreement for signatures', () => {
  const html = renderToStaticMarkup(
    createElement(Contracts, {
      projects: [],
      contracts: [
        {
          id: 44,
          project_id: 7,
          project_name: 'Northstar client portal',
          filename: 'northstar-demo-agreement.pdf',
          version: 1,
          status: 'unsigned',
          signatures: [],
          uploaded_by: 12,
          project_client_id: 18,
          project_owner_id: 12,
        },
      ],
      activeProjectId: null,
      setActiveProject: () => {},
      setContractProjectId: () => {},
      onBackToProject: () => {},
      onContractUpdated: () => {},
      role: 'Admin',
      authUser: { role: 'admin' },
      live: false,
      reviewContract: () => {},
      signContract: () => {},
      requestAmendment: () => {},
      notify: () => {},
      setModal: () => {},
      openContract: () => {},
    }),
  );

  assert.match(html, /Approve for signatures/);
  assert.match(html, /disabled[^>]*>Approve contract<\/button>/);
  assert.match(html, /Approve for signatures first, then collect both signatures/);
  assert.match(html, />unsigned<\/span>/);
});

test('opening contracts clears unread contract notifications but keeps other alerts unread', () => {
  const notifications = [
    { id: 1, kind: 'contract', read: false },
    { id: 2, kind: 'contract', read: true },
    { id: 3, kind: 'message', read: false },
  ];
  const unreadContracts = getUnreadContractNotifications(notifications);
  assert.deepEqual(unreadContracts.map((item) => item.id), [1]);

  const updated = markContractNotificationsRead(
    notifications,
    unreadContracts.map((item) => item.id),
  );
  assert.equal(getUnreadContractNotifications(updated).length, 0);
  assert.equal(updated.find((item) => item.id === 3)?.read, false);
});

// API task IDs can be numeric even when a saved link contains a string.
test('a completed prerequisite activates only its linked tasks', () => {
  const tasks: any[] = [
    { id: 'a', status: 'Done', triggerTaskIds: ['2'] },
    { id: 'b', serverId: 2 },
    { id: 'c', serverId: 3 },
  ];
  assert.deepEqual(
    applyTaskTriggers(tasks).map((task) => task.triggered),
    [false, true, false],
  );
  assert.equal(tasks[1].triggered, undefined);
});

// Exercise the same local state transitions used by the board and task dialog.
test('completion, editing links and reopening update dependent tasks immediately', async () => {
  let tasks: any[] = [
    { id: 'a', project: 1, status: 'To do', triggerTaskIds: ['b'] },
    { id: 'b', project: 1, status: 'To do' },
    { id: 'c', project: 1, status: 'To do' },
  ];
  const actions = taskActions({
    setTasks: (change) => {
      tasks = change(tasks);
    },
    setSelectedTask: () => {},
    notify: () => {},
    authUser: null,
    apiPeople: [],
    projectTeams: {},
    projects: [],
    activeProject: 1,
    setModal: () => {},
    tasks,
  });
  await actions.saveTaskPosition(tasks[0], 'Done', 0);
  assert.equal(tasks[1].triggered, true);
  assert.equal(tasks[1].position, 0);
  await actions.saveTaskWorkflow(tasks[0], { triggerTaskIds: ['c'] });
  assert.equal(tasks[1].triggered, false);
  assert.equal(tasks[2].triggered, true);
  await actions.changeTaskStatus(tasks[0], 'To do');
  assert.equal(tasks[2].triggered, false);
});

// Progress should count only work assigned to the selected stage.
test('roadmap gives half credit for review and ignores other stages', () => {
  const result = roadmapStageMetrics({ id: 1 }, [
    { projectStepId: '1', status: 'Done' },
    { projectStepId: 1, status: 'In review' },
    { projectStepId: 2, status: 'To do' },
  ]);
  assert.equal(result.progress, 75);
  assert.equal(result.status, 'in_progress');
  assert.equal(roadmapStageMetrics({ id: 1, progress: 20 }, []).progress, 20);
});

// The project list and workspace should agree on which status takes priority.
test('cancellation takes priority over completion and pending confirmation', () => {
  const project: Record<string, any> = { completionDueAt: '2026-12-25' };
  assert.equal(projectStatus(project), 'Awaiting client confirmation');
  project.completedAt = '2026-12-24';
  assert.equal(projectStatus(project), 'Completed');
  project.cancellationStatus = 'Cancelled';
  assert.equal(projectStatus(project), 'Cancelled');
});

test('contract preview opens a tab before fetching the protected PDF', async () => {
  const previousFetch = globalThis.fetch;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousCreateObjectURL = URL.createObjectURL;
  const previewWindow = {
    location: { href: '' },
    addEventListener: () => {},
    close: () => {},
  };
  let openedWith;

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => 'test-token' },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      open: (...args: unknown[]) => {
        openedWith = args;
        return previewWindow;
      },
    },
  });
  globalThis.fetch = async (url, options) => {
    assert.deepEqual(openedWith, ['about:blank', '_blank']);
    assert.equal(url, '/api/contracts/42/file');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return new Response(new Blob(['contract pdf'], { type: 'application/pdf' }));
  };
  URL.createObjectURL = () => 'blob:contract-preview';

  try {
    const actions = contractActions({
      setContractFiles: () => {},
      notify: () => {},
      setCancellationRequests: () => {},
      setProjects: () => {},
      cancellationRequests: [],
      projects: [],
      setModal: () => {},
    });
    const pending = actions.openContract(42);
    assert.deepEqual(openedWith, ['about:blank', '_blank']);
    await pending;
    assert.equal(previewWindow.location.href, 'blob:contract-preview');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
    if (previousLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', previousLocalStorage);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
    URL.createObjectURL = previousCreateObjectURL;
  }
});

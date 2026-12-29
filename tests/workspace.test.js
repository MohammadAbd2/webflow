import assert from 'node:assert/strict';
import test from 'node:test';
import { contractActions } from '../src/actions/contractActions.js';
import { taskActions } from '../src/actions/taskActions.js';
import { applyTaskTriggers } from '../src/tasks/taskTriggers.js';
import { roadmapStageMetrics } from '../src/projects/roadmapStageMetrics.js';
import { projectStatus } from '../src/projects/projectStatus.js';

// API task IDs can be numeric even when a saved link contains a string.
test('a completed prerequisite activates only its linked tasks', () => {
  const tasks = [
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
  let tasks = [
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
    apiPeople: [],
    projectTeams: {},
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
  const project = { completionDueAt: '2026-12-25' };
  assert.equal(projectStatus(project), 'Awaiting client confirmation');
  project.completedAt = '2026-12-24';
  assert.equal(projectStatus(project), 'Completed');
  project.cancellationStatus = 'Cancelled';
  assert.equal(projectStatus(project), 'Cancelled');
});

test('contract preview opens a tab before fetching the protected PDF', async () => {
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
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
  globalThis.window = {
    open: (...args) => {
      openedWith = args;
      return previewWindow;
    },
  };
  globalThis.fetch = async (url, options) => {
    assert.deepEqual(openedWith, ['about:blank', '_blank']);
    assert.equal(url, '/api/contracts/42/file');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return new Response(new Blob(['contract pdf'], { type: 'application/pdf' }));
  };
  URL.createObjectURL = () => 'blob:contract-preview';

  try {
    const actions = contractActions({ notify: () => {} });
    const pending = actions.openContract(42);
    assert.deepEqual(openedWith, ['about:blank', '_blank']);
    await pending;
    assert.equal(previewWindow.location.href, 'blob:contract-preview');
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.window = previousWindow;
    if (previousLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', previousLocalStorage);
    } else {
      delete globalThis.localStorage;
    }
    URL.createObjectURL = previousCreateObjectURL;
  }
});

import { useEffect, useRef, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { ArrowRight, LockKeyhole, Plus } from 'lucide-react';
import { SprintReviewForm } from '../sprints/SprintReviewForm';
import { TaskCardBoard } from './TaskCardBoard';
import { TaskWorkflowEditor } from './TaskWorkflowEditor';

// Render task columns and handle task movement across the board.
export function Board({
  project,
  contractSigned,
  tasks,
  setSelectedTask,
  setModal,
  changeTaskStatus,
  saveTaskPosition,
  saveTaskWorkflow,
  projectSteps = [],
  notify,
  onSprintChanged,
}) {
  const columns = ['To do', 'In progress', 'In review', 'Done'];
  const [selectedStage, setSelectedStage] = useState('all');
  const [selectedSprint, setSelectedSprint] = useState(null);
  const [sprints, setSprints] = useState([]);
  const [sprintsLoading, setSprintsLoading] = useState(Boolean(project?.serverId));
  const [showSprintForm, setShowSprintForm] = useState(false);
  const [sprintName, setSprintName] = useState('');
  const [sprintStart, setSprintStart] = useState(new Date().toISOString().slice(0, 10));
  const [sprintEnd, setSprintEnd] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 13);
    return date.toISOString().slice(0, 10);
  });
  const [datesTouched, setDatesTouched] = useState(false);
  const [workflowTask, setWorkflowTask] = useState(null);
  const stages = projectSteps.map((step, index) =>
    typeof step === 'string' ? { id: null, name: step, index } : { ...step, index },
  );
  const selectedStep = stages.find((step) => String(step.id ?? step.index) === selectedStage);
  const sprintTasks =
    selectedSprint === null
      ? tasks
      : tasks.filter((task) =>
          selectedSprint === 'backlog'
            ? !task.sprintId
            : String(task.sprintId) === String(selectedSprint),
        );
  const allTasks = sprintTasks.map((task) => ({
    ...task,
    triggered: tasks.some(
      (source) =>
        (source.triggerTaskIds || []).map(String).includes(String(task.serverId ?? task.id)) &&
        source.status === 'Done',
    ),
  }));
  const visibleTasks =
    selectedStage === 'all'
      ? allTasks
      : selectedStage === 'unassigned'
        ? allTasks.filter((task) => !task.projectStepId)
        : allTasks.filter(
            (task) =>
              selectedStep &&
              (selectedStep.id
                ? String(task.projectStepId) === String(selectedStep.id)
                : selectedStep.index === 0 && !task.projectStepId),
          );
  const dragging = useRef(null);
  const [draggedId, setDraggedId] = useState(null);
  const [destination, setDestination] = useState(null);
  const [saving, setSaving] = useState(null);
  useEffect(() => {
    if (!project?.serverId) {
      try {
        setSprints(JSON.parse(localStorage.getItem(`webflow_sprints_${project?.id}`) || '[]'));
      } catch {
        setSprints([]);
      }
      setSprintsLoading(false);
      return;
    }
    let active = true;
    setSprintsLoading(true);
    workspaceRequest(`/projects/${project.serverId}/sprints`)
      .then((rows) => {
        if (active)
          setSprints(
            rows.map((row) => ({
              ...row,
              id: row.id,
              serverId: row.id,
              start: row.start_date,
              end: row.end_date,
            })),
          );
      })
      .catch((error) => {
        if (active) notify(error.message);
      })
      .finally(() => {
        if (active) setSprintsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project?.id, project?.serverId, notify]);
  useEffect(() => {
    if (!sprints.length || datesTouched) return;
    const last = [...sprints]
      .sort((a, b) => String(a.end || a.end_date).localeCompare(String(b.end || b.end_date)))
      .at(-1);
    if (!last) return;
    const start = new Date(`${last.end || last.end_date}T12:00:00`);
    start.setDate(start.getDate() + 1);
    const previousStart = new Date(`${last.start || last.start_date}T12:00:00`),
      previousEnd = new Date(`${last.end || last.end_date}T12:00:00`);
    const duration = Math.max(
      1,
      Math.round((previousEnd.getTime() - previousStart.getTime()) / 86400000) + 1,
    );
    const end = new Date(start);
    end.setDate(end.getDate() + duration - 1);
    setSprintStart(start.toISOString().slice(0, 10));
    setSprintEnd(end.toISOString().slice(0, 10));
    if (!sprintName) setSprintName(`Sprint ${String(sprints.length + 1).padStart(2, '0')}`);
  }, [sprints, datesTouched, sprintName]);

  // Create a sprint from the board’s planning controls.
  async function createSprint(event) {
    event.preventDefault();
    if (!sprintName.trim() || !sprintStart || !sprintEnd || sprintEnd < sprintStart) {
      notify('Enter a sprint name and a valid start and delivery date.');
      return;
    }
    try {
      const result = await workspaceRequest(`/projects/${project.serverId}/sprints`, {
        method: 'POST',
        data: { name: sprintName.trim(), start_date: sprintStart, end_date: sprintEnd },
      });
      const sprint = { ...result, serverId: result.id, start: result.start_date, end: result.end_date };
      setSprints((old) => [...old, sprint]);
      setShowSprintForm(false);
      setSprintName('');
      setDatesTouched(false);
      notify('Sprint created with the selected dates.');
      onSprintChanged?.();
    } catch (error) {
      notify(error.message);
    }
  }

  // Clear the drop target and dragged task when a move ends.
  function clearDrag() {
    dragging.current = null;
    setDraggedId(null);
    setDestination(null);
  }

  // Place the dragged task in its new column and save its position.
  async function drop(event, column, beforeId = null) {
    if (!dragging.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (
      selectedSprint !== 'backlog' &&
      sprints.find((sprint) => String(sprint.id) === String(selectedSprint))?.status !== 'active'
    ) {
      clearDrag();
      notify('Start this sprint before moving its tasks.');
      return;
    }
    const task = tasks.find((item) => item.id === dragging.current);
    if (beforeId === task?.id) {
      clearDrag();
      return;
    }
    if (!contractSigned && column !== 'To do') {
      clearDrag();
      notify('Approve or sign the project contract before starting task work.');
      return;
    }
    const rows = visibleTasks.filter((item) => item.status === column && item.id !== task?.id);
    const position = beforeId
      ? Math.max(
          0,
          rows.findIndex((item) => item.id === beforeId),
        )
      : rows.length;
    clearDrag();
    if (!task || saving) return;
    setSaving(task.id);
    try {
      if (saveTaskPosition) await saveTaskPosition(task, column, position);
      else if (task.status !== column) await changeTaskStatus(task, column);
    } finally {
      setSaving(null);
    }
  }
  return (
    <>
      <section className="panel sprint-planning-panel">
        <div className="panel-heading sprint-planning-heading">
          <div>
            <span className="sprint-planning-eyebrow">PROJECT DELIVERY</span>
            <h2>Sprints & backlog</h2>
            <p>Plan sprint dates, then open a board to organize the work.</p>
          </div>
          <button
            type="button"
            className="primary-button sprint-add-button"
            onClick={() => setShowSprintForm((value) => !value)}
            disabled={!project?.serverId}
          >
            <Plus size={15} /> Add sprint
          </button>
        </div>
        {!contractSigned && (
          <p className="sprint-lock-note">
            <LockKeyhole size={15} /> Sprint tasks stay locked from active delivery until the project
            contract is approved or signed.
          </p>
        )}
        {showSprintForm && (
          <form className="sprint-create-form" onSubmit={createSprint}>
            <label>
              Sprint name
              <input
                required
                value={sprintName}
                onChange={(event) => setSprintName(event.target.value)}
                placeholder={`Sprint ${String(sprints.length + 1).padStart(2, '0')}`}
              />
            </label>
            <label>
              Start date
              <input
                required
                type="date"
                value={sprintStart}
                onChange={(event) => {
                  setDatesTouched(true);
                  setSprintStart(event.target.value);
                }}
              />
            </label>
            <label>
              Delivery date
              <input
                required
                type="date"
                min={sprintStart}
                value={sprintEnd}
                onChange={(event) => {
                  setDatesTouched(true);
                  setSprintEnd(event.target.value);
                }}
              />
            </label>
            <button className="primary-button" type="submit">
              Create sprint
            </button>
          </form>
        )}
        <div className="sprint-overview-grid">
          <button
            type="button"
            className={`sprint-overview-card ${selectedSprint === 'backlog' ? 'selected' : ''}`}
            onClick={() => setSelectedSprint('backlog')}
          >
            <b>Backlog</b>
            <span>{tasks.filter((task) => !task.sprintId).length} tasks · not scheduled</span>
            <small>Plan work before assigning it to a sprint</small>
            <span className="sprint-open-action">
              Open backlog board <ArrowRight size={14} />
            </span>
          </button>
          {sprintsLoading ? (
            <p className="activity-empty">Loading project sprints…</p>
          ) : (
            sprints.map((sprint) => {
              const sprintTasksAll = tasks.filter((task) => String(task.sprintId) === String(sprint.id));
              const done = sprintTasksAll.filter((task) => task.status === 'Done').length;
              return (
                <article
                  className={`sprint-overview-card ${String(selectedSprint) === String(sprint.id) ? 'selected' : ''}`}
                  key={sprint.id}
                >
                  <button
                    type="button"
                    className="sprint-overview-select"
                    onClick={() => setSelectedSprint(sprint.id)}
                  >
                    <b>{sprint.name}</b>
                    <span>
                      {sprint.start || sprint.start_date} – {sprint.end || sprint.end_date}
                    </span>
                    <small>
                      {done} / {sprintTasksAll.length} tasks completed · {sprint.status || 'planned'}
                    </small>
                    <span className="sprint-open-action">
                      Open sprint board <ArrowRight size={14} />
                    </span>
                  </button>
                  <SprintReviewForm
                    sprint={sprint}
                    project={project}
                    onSaved={(updated) =>
                      setSprints((old) =>
                        old.map((item) =>
                          item.id === updated.id
                            ? { ...item, ...updated, start: updated.start_date, end: updated.end_date }
                            : item,
                        ),
                      )
                    }
                    notify={notify}
                  />
                </article>
              );
            })
          )}
        </div>
      </section>
      {selectedSprint !== null && (
        <>
          <div className="task-board-context">
            <b>
              {selectedSprint === 'backlog'
                ? 'Backlog'
                : sprints.find((sprint) => String(sprint.id) === String(selectedSprint))?.name ||
                  'Sprint tasks'}
            </b>
            <button type="button" className="text-button" onClick={() => setSelectedSprint(null)}>
              Back to sprints
            </button>
          </div>
          {selectedSprint !== 'backlog' && !contractSigned && (
            <p className="sprint-lock-note">
              <LockKeyhole size={15} /> Sprint tasks cannot be moved into active roadmap stages before
              contract approval or signatures.
            </p>
          )}
          <div className="task-stage-tabs" role="tablist" aria-label="Task roadmap stages">
            <button
              type="button"
              className={selectedStage === 'all' ? 'active' : ''}
              onClick={() => setSelectedStage('all')}
            >
              All stages <span>{sprintTasks.length}</span>
            </button>
            <button
              type="button"
              className={selectedStage === 'unassigned' ? 'active' : ''}
              onClick={() => setSelectedStage('unassigned')}
            >
              Unassigned stage <span>{sprintTasks.filter((task) => !task.projectStepId).length}</span>
            </button>
            {stages.map((step) => (
              <button
                type="button"
                key={step.id ?? step.name}
                className={selectedStage === String(step.id ?? step.index) ? 'active' : ''}
                onClick={() => setSelectedStage(String(step.id ?? step.index))}
              >
                {step.name}
                <span>
                  {
                    sprintTasks.filter((task) =>
                      step.id
                        ? String(task.projectStepId) === String(step.id)
                        : step.index === 0 && !task.projectStepId,
                    ).length
                  }
                </span>
              </button>
            ))}
          </div>
          <div className="task-board">
            {columns.map((column) => {
              const rows = visibleTasks
                .filter((task) => task.status === column)
                .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
              return (
                <section
                  className={`board-column ${destination === column ? 'board-drop-target' : ''}`}
                  key={column}
                  aria-label={column}
                  onDragOver={(event) => {
                    if (!dragging.current) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDestination(column);
                  }}
                  onDragLeave={(event) => {
                    if (
                      !(event.relatedTarget instanceof Node) ||
                      !event.currentTarget.contains(event.relatedTarget)
                    )
                      setDestination((current) => (current === column ? null : current));
                  }}
                  onDrop={(event) => drop(event, column)}
                >
                  <div className="column-head">
                    <span>
                      <i className={`column-dot ${column.toLowerCase().replace(' ', '-')}`} />
                      <b>{column}</b>
                      <em>{rows.length}</em>
                    </span>
                  </div>
                  <div className="column-content">
                    {rows.map((task) => (
                      <div
                        key={task.id}
                        onDragOver={(event) => {
                          if (dragging.current && dragging.current !== task.id) event.preventDefault();
                        }}
                        onDrop={(event) => drop(event, column, task.id)}
                      >
                        <TaskCardBoard
                          task={task}
                          open={() => setSelectedTask(task)}
                          moving={draggedId === task.id || saving === task.id}
                          draggable={!saving}
                          onWorkflow={() => setWorkflowTask(workflowTask === task.id ? null : task.id)}
                          onDragStart={(event) => {
                            if (
                              selectedSprint !== 'backlog' &&
                              sprints.find((sprint) => String(sprint.id) === String(selectedSprint))
                                ?.status !== 'active'
                            ) {
                              event.preventDefault();
                              notify('Start this sprint before moving its tasks.');
                              return;
                            }
                            event.dataTransfer.setData('text/plain', String(task.id));
                            event.dataTransfer.effectAllowed = 'move';
                            dragging.current = task.id;
                            setDraggedId(task.id);
                          }}
                          onDragEnd={clearDrag}
                        />
                        {workflowTask === task.id && (
                          <TaskWorkflowEditor
                            task={task}
                            tasks={tasks}
                            stages={stages}
                            contractSigned={contractSigned}
                            saveTaskWorkflow={saveTaskWorkflow}
                            close={() => setWorkflowTask(null)}
                          />
                        )}
                      </div>
                    ))}
                    <button className="add-card" onClick={() => setModal('task')}>
                      <Plus size={15} /> Add task
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

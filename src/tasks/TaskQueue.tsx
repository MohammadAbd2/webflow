import Avatar from '../components/Avatar';
import EmptyState from '../components/EmptyState';
import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { ProjectPicker } from '../projects/ProjectPicker';
import { CalendarDays, ListTodo, Plus, Sparkles, WandSparkles } from 'lucide-react';
import { SprintReviewForm } from '../sprints/SprintReviewForm';
import { people } from '../data/people';
import { SprintMove } from '../sprints/SprintMove';

const previewSprints = [
  { id: 'sprint-1', name: 'Sprint 01 · Foundation', start: '2026-11-23', end: '2026-12-04' },
  { id: 'sprint-2', name: 'Sprint 02 · Delivery', start: '2026-12-07', end: '2026-12-18' },
];
const ignoreNotification: (message: string) => void = () => {};

// Coordinate backlog, sprint planning, and the project task board.
export function TaskQueue({
  project,
  projects = [],
  setActiveProject,
  apiPeople = [],
  authUser,
  projectTeams = {},
  tasks,
  setSelectedTask,
  setModal,
  role,
  setTasks,
  notify = ignoreNotification,
}) {
  const [tab, setTab] = useState('Backlog');
  const [movingTask, setMovingTask] = useState(null);
  const [showSprintForm, setShowSprintForm] = useState(false);
  const [sprintName, setSprintName] = useState('');
  const [sprintStart, setSprintStart] = useState(new Date().toISOString().slice(0, 10));
  const [sprintEnd, setSprintEnd] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 13);
    return date.toISOString().slice(0, 10);
  });
  const [sprints, setSprints] = useState(() => {
    if (!project || project.serverId) return [];
    try {
      return (
        JSON.parse(localStorage.getItem(`webflow_sprints_${project.id}`) || 'null') || previewSprints
      );
    } catch {
      return previewSprints;
    }
  });
  useEffect(() => {
    if (project && !project.serverId)
      localStorage.setItem(`webflow_sprints_${project.id}`, JSON.stringify(sprints));
  }, [sprints, project]);
  useEffect(() => {
    if (!project?.serverId) return;
    const controller = new AbortController();
    workspaceRequest(`/projects/${project.serverId}/sprints`, { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted)
          setSprints(
            rows.map((item) => ({
              ...item,
              id: item.id,
              name: item.name,
              start: item.start_date,
              end: item.end_date,
              serverId: item.id,
            })),
          );
      })
      .catch((error) => {
        if (!controller.signal.aborted) notify(error.message);
      });
    return () => controller.abort();
  }, [project, notify]);
  useEffect(() => {
    if (!sprints.length) return;
    const last = [...sprints].sort((a, b) => String(a.end).localeCompare(String(b.end))).at(-1);
    if (!last?.start || !last?.end) return;
    const start = new Date(`${last.end}T12:00:00`);
    start.setDate(start.getDate() + 1);
    const duration = Math.max(
      1,
      Math.round(
        (new Date(`${last.end}T12:00:00`).getTime() -
          new Date(`${last.start}T12:00:00`).getTime()) /
          86400000,
      ) + 1,
    );
    const end = new Date(start);
    end.setDate(end.getDate() + duration - 1);
    setSprintStart(start.toISOString().slice(0, 10));
    setSprintEnd(end.toISOString().slice(0, 10));
    if (!sprintName) setSprintName(`Sprint ${String(sprints.length + 1).padStart(2, '0')}`);
  }, [sprints, sprintName]);

  // Save the sprint name and dates entered in the queue.
  const createSprintManually = async (event) => {
    event.preventDefault();
    if (!project || !sprintName.trim() || !sprintStart || !sprintEnd || sprintEnd < sprintStart) {
      notify('Enter a sprint name and a valid start and delivery date.');
      return;
    }
    try {
      const result = project.serverId
        ? await workspaceRequest(`/projects/${project.serverId}/sprints`, {
            method: 'POST',
            data: { name: sprintName.trim(), start_date: sprintStart, end_date: sprintEnd },
          })
        : null;
      const row = result
        ? {
            id: result.id,
            name: result.name,
            start: result.start_date,
            end: result.end_date,
            serverId: result.id,
          }
        : {
            id: `local-sprint-${Date.now()}`,
            name: sprintName.trim(),
            start: sprintStart,
            end: sprintEnd,
          };
      setSprints((old) => [...old, row]);
      setShowSprintForm(false);
      setSprintName('');
      notify('Sprint created with the selected dates.');
    } catch (error) {
      notify(error.message);
    }
  };

  // Move a task to the selected sprint or return it to the backlog.
  const assign = async (task, sprintId) => {
    setMovingTask(task.id);
    if (task.serverId && project?.serverId) {
      try {
        await workspaceRequest(`/tasks/${task.serverId}/sprint`, {
          method: 'PATCH',
          data: { sprint_id: sprintId ? Number(sprintId) : null },
        });
      } catch (error) {
        notify(error.message);
        setMovingTask(null);
        return;
      }
    }
    setTasks((old) => old.map((t) => (t.id === task.id ? { ...t, sprintId: sprintId || '' } : t)));
    setMovingTask(null);
  };
  const visible =
    tab === 'Backlog'
      ? tasks.filter((t) => !t.sprintId && t.status !== 'Done')
      : tab === 'Sprint review'
        ? tasks.filter((t) => t.status === 'In review' || t.status === 'Done')
        : tasks.filter((t) => String(t.sprintId) === String(tab));
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />{' '}
            {role === 'Employee' ? 'PERSONAL WORKSPACE' : 'TEAM DELIVERY'}
          </div>
          <h1>{role === 'Employee' ? 'My tasks' : 'Task queue'}</h1>
          <p className="lead">Plan the backlog, timebox delivery, and review completed work.</p>
        </div>
        <div className="task-create-actions">
          {role !== 'Client' && (
            <ProjectPicker projects={projects} project={project} onSelect={setActiveProject} />
          )}
          <button className="primary-button" disabled={!project} onClick={() => setModal('task')}>
            <Plus size={16} /> Create task
          </button>
        </div>
      </div>
      <div className="queue-callout">
        <span className="queue-callout-icon">
          <WandSparkles size={19} />
        </span>
        <div>
          <b>Smart assignment is ready to help.</b>
          <p>Complex tasks go to experienced teammates. Each person gets one active task at a time.</p>
        </div>
        <button className="secondary-button" disabled={!project} onClick={() => setModal('ai')}>
          <Sparkles size={15} /> Draft tasks from scope
        </button>
      </div>
      <div className="panel queue-panel">
        <div className="panel-heading">
          <div>
            <h2>Delivery planning</h2>
            <p>Move backlog work into dated sprints and review outcomes.</p>
          </div>
          <button
            className="secondary-button"
            disabled={
              !project ||
              (role === 'Employee' &&
                authUser &&
                (authUser.id !== project?.ownerUserId || !authUser.tags?.includes('product_owner')))
            }
            onClick={() => setShowSprintForm((value) => !value)}
          >
            <Plus size={15} /> Add sprint
          </button>
        </div>
        {showSprintForm && (
          <form className="sprint-create-form" onSubmit={createSprintManually}>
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
                onChange={(event) => setSprintStart(event.target.value)}
              />
            </label>
            <label>
              Delivery date
              <input
                required
                type="date"
                min={sprintStart}
                value={sprintEnd}
                onChange={(event) => setSprintEnd(event.target.value)}
              />
            </label>
            <button className="primary-button">Create sprint</button>
          </form>
        )}
        <div className="sprint-tabs">
          {['Backlog', ...sprints.map((s) => s.id), 'Sprint review'].map((key) => {
            const sprint = sprints.find((s) => s.id === key);
            return (
              <button key={key} className={tab === key ? 'selected' : ''} onClick={() => setTab(key)}>
                {sprint ? sprint.name : key}
                {sprint && (
                  <small>
                    {sprint.start} – {sprint.end}
                  </small>
                )}
              </button>
            );
          })}
        </div>
        {tab === 'Sprint review' && (
          <div className="sprint-review-list">
            {sprints.map((sprint) => (
              <article className="sprint-review-list-item" key={sprint.id}>
                <b>{sprint.name}</b>
                <SprintReviewForm
                  sprint={sprint}
                  project={project}
                  onSaved={(updated) =>
                    setSprints((old) =>
                      old.map((item) =>
                        item.id === updated.id
                          ? { ...item, start: updated.start_date, end: updated.end_date, ...updated }
                          : item,
                      ),
                    )
                  }
                  notify={notify}
                />
              </article>
            ))}
          </div>
        )}
        <div className="queue-head">
          <span>TASK</span>
          <span>TEAM</span>
          <span>COMPLEXITY</span>
          <span>ASSIGNEE</span>
          <span>STATUS</span>
          <span>SPRINT</span>
        </div>
        {visible.map((t) => (
          <div className="queue-row sprint-row" key={t.id}>
            <button className="queue-task-open" onClick={() => setSelectedTask(t)}>
              <b>{t.title}</b>
              <small>
                {t.id} · {t.priority} priority
              </small>
            </button>
            <span>
              <span className="label-tag">{t.label}</span>
            </span>
            <span>
              <span className={`complexity ${t.complexity.toLowerCase()}`}>{t.complexity}</span>
            </span>
            <span className="queue-assignee">
              <Avatar id={t.assignee} size="mini-avatar" />
              {t.assigneeName?.split(' ')[0] ||
                apiPeople
                  .find((person) => String(person.id) === String(t.assignee))
                  ?.name.split(' ')[0] ||
                people[t.assignee]?.name.split(' ')[0] ||
                'Unassigned'}
            </span>
            <span>
              <span className={`stage-badge ${t.status.toLowerCase().replace(' ', '-')}`}>
                {t.status}
              </span>
            </span>
            {(() => {
              const team = (projectTeams[project?.id] || []).find(
                (item) => String(item.id) === String(t.team_id),
              );
              const canPlan =
                role !== 'Employee' ||
                !authUser ||
                (authUser.id === project?.ownerUserId && authUser.tags?.includes('product_owner')) ||
                (authUser.tags?.includes('scrum_master') &&
                  String(team?.scrumMasterId) === String(authUser.id));
              const chosen = sprints.find((item) => String(item.id) === String(t.sprintId));
              return canPlan ? (
                <SprintMove
                  task={t}
                  sprints={sprints}
                  current={chosen}
                  saving={movingTask !== null}
                  move={assign}
                />
              ) : (
                <span
                  className="sprint-readonly"
                  title="Only the project owner or team scrum master can plan sprints"
                >
                  <CalendarDays size={13} />
                  {chosen?.name || 'Backlog'}
                </span>
              );
            })()}
          </div>
        ))}
        {!visible.length && (
          <EmptyState
            icon={ListTodo}
            title="Nothing here yet"
            text={
              tab === 'Backlog'
                ? 'Your backlog is clear. Add tasks or generate task drafts.'
                : 'No tasks are currently in this view.'
            }
          />
        )}
      </div>
    </>
  );
}

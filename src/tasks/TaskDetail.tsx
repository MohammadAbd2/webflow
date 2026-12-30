import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  MoreHorizontal,
  Target,
  X,
} from 'lucide-react';
import { TaskEditForm } from './TaskEditForm';
import { people } from '../data/people';
import { workspaceRequest } from '../api/workspaceRequest';

// Show task details, activity, sharing, and permitted task actions.
export function TaskDetail({
  task,
  close,
  setTasks,
  notify,
  changeStatus,
  updateTask,
  canEdit,
  canManage,
  duplicateTask,
  deleteTask,
  authUser,
  apiPeople = [],
  availableTeams = [],
}) {
  const [comment, setComment] = useState('');
  const [comments, setComments] = useState(task.commentItems || []);
  const [commentsLoading, setCommentsLoading] = useState(Boolean(task.serverId));
  const [commentSaving, setCommentSaving] = useState(false);
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('webflow_saved_tasks') || '[]').includes(task.id);
    } catch {
      return false;
    }
  });
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (task.serverId) return;
    setComments(task.commentItems || []);
    setCommentsLoading(false);
  }, [task.id, task.serverId, task.commentItems]);

  useEffect(() => {
    if (!task.serverId) return;
    const controller = new AbortController();
    setCommentsLoading(true);
    workspaceRequest(`/tasks/${task.serverId}/comments`, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setComments(rows);
        setTasks((old) =>
          old.map((item) =>
            item.id === task.id ? { ...item, comments: rows.length, commentItems: rows } : item,
          ),
        );
      })
      .catch((error) => {
        if (!controller.signal.aborted) notify(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCommentsLoading(false);
      });
    return () => controller.abort();
  }, [task.id, task.serverId, notify, setTasks]);

  // Bookmark or unbookmark this task in the current browser.
  const toggleSave = () => {
    const current = JSON.parse(localStorage.getItem('webflow_saved_tasks') || '[]');
    const next = saved ? current.filter((x) => x !== task.id) : [...current, task.id];
    localStorage.setItem('webflow_saved_tasks', JSON.stringify(next));
    setSaved(!saved);
  };

  // Share a link that opens this task directly.
  const share = async () => {
    const url = new URL(location.href);
    url.searchParams.set('task', task.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      notify('Task link copied');
    } catch {
      notify(`Task reference: ${task.id}`);
    }
  };

  // Persist comments for server tasks and keep unauthenticated preview comments local.
  const addComment = async () => {
    if (!comment.trim() || commentSaving) return;
    setCommentSaving(true);
    try {
      const added = task.serverId
        ? await workspaceRequest(`/tasks/${task.serverId}/comments`, {
            method: 'POST',
            data: { body: comment.trim() },
          })
        : {
            author_name: authUser?.name || 'You',
            body: comment.trim(),
            created_at: new Date().toISOString(),
          };
      setComments((old) => [...old, added]);
      setTasks((old) =>
        old.map((item) =>
          item.id === task.id
            ? {
                ...item,
                comments: (item.comments || 0) + 1,
                commentItems: [...(item.commentItems || []), added],
              }
            : item,
        ),
      );
      setComment('');
      notify(task.serverId ? 'Comment added to task activity.' : 'Comment added to preview activity.');
    } catch (error) {
      notify(error.message);
    } finally {
      setCommentSaving(false);
    }
  };
  return (
    <div
      className="detail-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <aside className="task-detail">
        <div className="detail-top">
          <span className="task-id">{task.id}</span>
          <div>
            <div className="task-more-wrap">
              <button
                className="icon-plain"
                aria-label="More task actions"
                onClick={() => setMore(!more)}
              >
                <MoreHorizontal size={18} />
              </button>
              {more && (
                <div className="task-more-menu">
                  {canEdit && (
                    <button
                      onClick={() => {
                        setEditing(true);
                        setMore(false);
                      }}
                    >
                      Edit task
                    </button>
                  )}
                  {canManage && (
                    <button
                      onClick={async () => {
                        setMore(false);
                        await duplicateTask(task);
                      }}
                    >
                      Duplicate task
                    </button>
                  )}
                  {canManage && (
                    <button
                      onClick={async () => {
                        setMore(false);
                        if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
                        if (await deleteTask(task)) close();
                      }}
                    >
                      Delete task
                    </button>
                  )}
                </div>
              )}
            </div>
            <button className="icon-plain" onClick={close}>
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="detail-project">
          <span className="project-dot violet" /> {task.projectName || 'Project'}{' '}
          <ChevronRight size={13} /> Task
        </div>
        <h2>{task.title}</h2>
        <div className="detail-tags">
          <span className={`stage-badge ${task.status.toLowerCase().replace(' ', '-')}`}>
            {task.status}
          </span>
          <span className={`priority-pill ${task.priority.toLowerCase()}`}>
            {task.priority} priority
          </span>
          <span className={`complexity ${task.complexity.toLowerCase()}`}>{task.complexity}</span>
        </div>
        <div className="detail-actions">
          <button className="secondary-button" onClick={share}>
            <ArrowRight size={15} /> Share
          </button>
          <button className="secondary-button" onClick={toggleSave}>
            <span>{saved ? '★' : '☆'}</span> {saved ? 'Saved' : 'Save'}
          </button>
          {canEdit && (
            <button
              className="secondary-button"
              onClick={() => changeStatus(task, task.status === 'Done' ? 'To do' : 'Done')}
            >
              <Check size={15} /> {task.status === 'Done' ? 'Reopen' : 'Complete'}
            </button>
          )}
        </div>
        {editing ? (
          <div className="detail-section">
            <h3>Edit task</h3>
            <TaskEditForm
              key={task.id}
              task={task}
              onSave={updateTask}
              onCancel={() => setEditing(false)}
              apiPeople={apiPeople}
              availableTeams={availableTeams}
            />
          </div>
        ) : (
          <>
            <div className="detail-section">
              <h3>Details</h3>
              <p>{task.description || 'Add a description to help your team understand the work.'}</p>
            </div>
            <div className="detail-properties">
              <div>
                <span>Assignee</span>
                <b>
                  <Avatar id={task.assignee} size="mini-avatar" />
                  {task.assigneeName || people[task.assignee]?.name || 'Unassigned'}
                </b>
              </div>
              <div>
                <span>Team</span>
                <b>
                  <span className="label-tag">{task.label}</span>
                </b>
              </div>
              <div>
                <span>Priority</span>
                <b>{task.priority}</b>
              </div>
              <div>
                <span>Complexity</span>
                <b>{task.complexity}</b>
              </div>
              <div>
                <span>Story points</span>
                <b>
                  <Target size={14} />
                  {task.points} points
                </b>
              </div>
              <div>
                <span>Estimated time</span>
                <b>
                  <Clock3 size={14} />
                  {task.estimatedHours ?? Number(task.points || 1) * 4} hours
                </b>
              </div>
              <div>
                <span>Due date</span>
                <b>
                  <CalendarDays size={14} />
                  {task.due}
                </b>
              </div>
            </div>
          </>
        )}
        <div className="detail-section">
          <h3>
            Activity <span className="count-bubble">{comments.length}</span>
          </h3>
          {commentsLoading && <p className="activity-empty">Loading task comments…</p>}
          {comments.map((item) => (
            <p className="task-comment" key={item.id || item.created_at}>
              <b>{item.author_name || item.author}</b>
              <span>{item.body || item.text}</span>
            </p>
          ))}
          <div className="comment-row">
            <Avatar id={authUser?.id || 'JD'} name={authUser?.name || 'You'} size="mini-avatar" />
            <input
              placeholder="Leave a comment…"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addComment();
                }
              }}
            />
            <button type="button" disabled={!comment.trim() || commentSaving} onClick={addComment}>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

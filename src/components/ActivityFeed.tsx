import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { Activity, BriefcaseBusiness, CheckCheck, Clock3, FileText } from 'lucide-react';
import { timeAgo } from '../utils/time';

// Load and page through recorded project events for the current workspace user.
export default function ActivityFeed({ authUser, projectId = null }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(Boolean(authUser));
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    if (!authUser) {
      setItems([]);
      setLoading(false);
      setError('');
      return undefined;
    }

    const controller = new AbortController();

    // Fetch recent events and keep only those relevant to the current project.
    async function refresh() {
      try {
        const rows = await workspaceRequest('/notifications?limit=100', { signal: controller.signal });
        const target = projectId ? `/projects/${projectId}` : null;
        setItems(
          rows.filter(
            (row) =>
              ['project', 'task', 'contract'].includes(row.kind) &&
              (!target || row.target === target || row.target.startsWith(`${target}/`)),
          ),
        );
        setError('');
      } catch (requestError: any) {
        if (!controller.signal.aborted) setError(requestError.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    refresh();
    const timer = setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [authUser, projectId]);

  if (loading && !items.length) return <p className="activity-empty">Loading project activity…</p>;
  if (error && !items.length)
    return (
      <p className="auth-error" role="alert">
        {error}
      </p>
    );
  if (!items.length)
    return (
      <p className="activity-empty">
        {authUser ? 'No recorded activity yet.' : 'Sign in to see saved workspace activity.'}
      </p>
    );

  // Choose an icon based on the type of activity.
  const iconFor = (item) =>
    item.kind === 'contract'
      ? FileText
      : item.kind === 'task'
        ? CheckCheck
        : item.kind === 'project'
          ? BriefcaseBusiness
          : Activity;
  return (
    <>
      <div className="activity-feed">
        {items.slice((page - 1) * pageSize, page * pageSize).map((item) => {
          const Icon = iconFor(item);
          return (
            <article className="activity-feed-item" key={item.id}>
              <span className={`activity-icon activity-icon-${item.kind}`}>
                <Icon size={16} />
              </span>
              <div>
                <b>{item.title}</b>
                <p>{item.body}</p>
                <small>
                  <Clock3 size={12} />
                  {timeAgo(item.created_at)}
                </small>
              </div>
            </article>
          );
        })}
      </div>
      <nav className="activity-pagination" aria-label="Activity pages">
        <button
          className="secondary-button"
          disabled={page <= 1}
          onClick={() => setPage((value) => value - 1)}
        >
          Newer
        </button>
        <span>
          Page {page} of {pageCount} · {items.length} events
        </span>
        <button
          className="secondary-button"
          disabled={page >= pageCount}
          onClick={() => setPage((value) => value + 1)}
        >
          Older
        </button>
      </nav>
    </>
  );
}

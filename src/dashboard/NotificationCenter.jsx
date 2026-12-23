import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  ListTodo,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { timeAgo } from '../utils/time';

const previewNotifications = [
  {
    id: 'n1',
    kind: 'security',
    title: 'New sign-in to your account',
    body: 'A sign-in was detected from Chrome · Copenhagen',
    created_at: new Date(Date.now() - 6 * 60000).toISOString(),
    read: false,
    target: 'Settings',
  },
  {
    id: 'n2',
    kind: 'message',
    title: 'Maya Kim sent you a message',
    body: 'The latest design pass is ready for your review.',
    created_at: new Date(Date.now() - 35 * 60000).toISOString(),
    read: false,
    target: 'Messages',
  },
  {
    id: 'n3',
    kind: 'project',
    title: 'Team invitation received',
    body: 'You were invited to the Website redesign project.',
    created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
    read: false,
    target: 'Invitations',
  },
  {
    id: 'n4',
    kind: 'security',
    title: 'Account status notice',
    body: 'Your account security and access settings are up to date.',
    created_at: new Date(Date.now() - 86400000).toISOString(),
    read: true,
    target: 'Settings',
  },
];

// Pick a clear icon for each notification category in the shared notification menu.
export function NotificationGlyph({ kind }) {
  if (kind === 'message') return <MessageSquareText size={16} />;
  if (kind === 'security') return <ShieldCheck size={16} />;
  if (kind === 'task') return <ListTodo size={16} />;
  return <BriefcaseBusiness size={16} />;
}

// Load signed-in notifications and route each item to its related workspace screen.
export function NotificationCenter({ onNavigate, authUser }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(previewNotifications);

  useEffect(() => {
    const token = localStorage.getItem('stride_token');
    if (!authUser || !token) {
      setItems(previewNotifications);
      return undefined;
    }

    let cancelled = false;

    // Refresh the notification menu for the signed-in user.
    const refresh = async () => {
      try {
        const response = await fetch('/api/notifications', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const notifications = await response.json();
        if (!cancelled) setItems(notifications);
      } catch {
        // Keep the last loaded notifications visible during a temporary network issue.
      }
    };

    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authUser]);

  const unreadCount = items.filter((item) => !item.read).length;

  // Mark a notification as read and update the unread count.
  const markRead = async (ids, all = false) => {
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    try {
      await fetch('/api/notifications/read', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(all ? { all: true } : { ids }),
      });
    } catch {
      // The next refresh will pick up the read state if the request did not reach the API.
    }
  };

  // Record the read state before following a notification link.
  const openNotification = (item) => {
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, read: true } : row)));
    markRead([item.id]);
    setOpen(false);

    const target = item.target || '';
    if (target === 'Messages' || target.startsWith('/messages')) return onNavigate('Messages');
    if (target === 'Invitations' || target === '/invitations') return onNavigate('Invitations');
    if (target === '/project-requests') return onNavigate('Client requests');
    if (target === '/roster-teams') return onNavigate('Teams');
    if (/^\/projects\/\d+$/.test(target)) return onNavigate(target);
    if (target === 'Projects' || target.startsWith('/projects')) return onNavigate('Projects');
    if (target.includes('admin')) return onNavigate('Approvals');
    return onNavigate('Settings');
  };

  return (
    <div className="notification-wrap">
      <button
        className="icon-square notification"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={18} />
        {unreadCount > 0 && <i />}
      </button>
      {open && (
        <div className="notification-popover">
          <div className="notification-head">
            <div>
              <b>Notifications</b>
              <small>{unreadCount ? `${unreadCount} unread updates` : 'You’re all caught up'}</small>
            </div>
            <button
              disabled={!unreadCount}
              onClick={() => {
                setItems((current) => current.map((item) => ({ ...item, read: true })));
                markRead([], true);
              }}
            >
              Mark all read
            </button>
          </div>
          <div className="notification-items">
            {items.length ? (
              items.map((item) => (
                <button
                  key={item.id}
                  className={`notification-item ${item.read ? 'read' : ''}`}
                  onClick={() => openNotification(item)}
                >
                  <span className={`notification-icon ${item.kind}`}>
                    <NotificationGlyph kind={item.kind} />
                  </span>
                  <span className="notification-text">
                    <b>{item.title}</b>
                    <small>{item.body}</small>
                    <time>{timeAgo(item.created_at)}</time>
                  </span>
                  {!item.read && <i className="unread-dot" />}
                </button>
              ))
            ) : (
              <div className="notification-empty">No notifications yet.</div>
            )}
          </div>
          <button
            className="notification-footer"
            onClick={() => {
              setOpen(false);
              onNavigate('Messages');
            }}
          >
            Open message center <ArrowRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

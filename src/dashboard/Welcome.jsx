import { Plus } from 'lucide-react';

// Greet the current user and show project creation when their role allows it.
export function Welcome({ role, authUser, canStartProject, setModal }) {
  return (
    <div className="welcome-row">
      <div>
        <div className="eyebrow">
          <span className="eyebrow-dot" />{' '}
          {role === 'Client'
            ? 'CLIENT PORTAL'
            : role === 'Admin'
              ? new Intl.DateTimeFormat('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })
                  .format(new Date())
                  .toUpperCase()
              : 'YOUR WORKSPACE'}
        </div>
        <h1>
          {`Good morning, ${authUser?.name?.split(' ')[0] || (role === 'Client' ? 'Jordan' : role === 'Admin' ? 'Maya' : 'Alex')}`}{' '}
          <span className="wave">✳</span>
        </h1>
        <p className="lead">
          {role === 'Client'
            ? 'Here’s the latest on your projects.'
            : role === 'Admin'
              ? 'Here’s what’s happening across your workspace.'
              : 'Ready to make progress? Here’s your day at a glance.'}
        </p>
      </div>
      {canStartProject && (
        <button className="primary-button" onClick={() => setModal('project')}>
          <Plus size={17} /> Start a project
        </button>
      )}
    </div>
  );
}

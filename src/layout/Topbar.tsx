import Avatar from '../components/Avatar';
import { ChevronRight, CircleHelp, Menu, Moon, Sun } from 'lucide-react';
import { NotificationCenter } from '../dashboard/NotificationCenter';

// Show the current screen, notifications, theme switch and account menu.
export function Topbar({
  setMobileNav,
  view,
  switchView,
  theme,
  toggleTheme,
  navigateNotification,
  authUser,
  setModal,
  onNotificationsChange,
}) {
  return (
    <header className="topbar">
      <div className="breadcrumbs">
        <button className="icon-plain mobile-menu" onClick={() => setMobileNav(true)}>
          <Menu size={19} />
        </button>
        <span>Workspace</span>
        <ChevronRight size={14} />
        <b>{view}</b>
      </div>
      <div className="top-actions">
        <button
          className="icon-square"
          aria-label="Help and support"
          title="Help and support"
          onClick={() => switchView('Messages')}
        >
          <CircleHelp size={18} />
        </button>
        <button
          className="icon-square theme-toggle"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <NotificationCenter
          onNavigate={navigateNotification}
          authUser={authUser}
          onNotificationsChange={onNotificationsChange}
        />
        <button
          className="account-avatar"
          title={authUser ? 'Account and sign out' : 'Sign in'}
          onClick={() => setModal('login')}
        >
          <Avatar
            id={authUser?.id}
            name={authUser?.name || 'Guest'}
            image={authUser?.profile_photo_url}
            size="top-avatar"
          />
        </button>
      </div>
    </header>
  );
}

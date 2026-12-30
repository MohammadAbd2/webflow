import {
  Settings2,
  X,
  LayoutDashboard,
  FolderKanban,
  ShieldCheck,
  Users,
  Search,
  BriefcaseBusiness,
  ListTodo,
  FileText,
  Activity,
  MessageSquareText,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type NavigationLink = [name: string, icon: LucideIcon];
type NavigationSection = [name: string, links: NavigationLink[]];

// Display role-specific navigation and unread invitation and approval counts.
export function Sidebar({
  mobileNav,
  setMobileNav,
  authUser,
  role,
  setRole,
  setView,

  view,
  switchView,
  unreadApprovalCount,
  unreadContractCount,
  invites,
}) {
  const section = (name: string, links: NavigationLink[]): NavigationSection => [name, links];
  const navItems =
    role === 'Admin'
      ? [
          section('Workspace', [
            ['Overview', LayoutDashboard],
            ['Projects', FolderKanban],
            ['Approvals', ShieldCheck],
            ['People & teams', Users],
            ['People directory', Search],
            ['Client requests', BriefcaseBusiness],
          ]),
          section('Manage', [
            ['Task queue', ListTodo],
            ['Contracts', FileText],
            ['Reports', Activity],
            ['Messages', MessageSquareText],
          ]),
        ]
      : role === 'Client'
        ? [
            section('Workspace', [
              ['Overview', LayoutDashboard],
              ['My projects', FolderKanban],
              ['Client requests', MessageSquareText],
              ['People directory', Search],
              ['Contracts', FileText],
              ['Messages', MessageSquareText],
            ]),
          ]
        : [
            section('Workspace', [
              ['Overview', LayoutDashboard],
              ['My projects', FolderKanban],
              ['Invitations', BriefcaseBusiness],
              ['My tasks', ListTodo],
              ['Team review', Users],
              ...(authUser?.role === 'employee' && authUser.tags?.includes('scrum_master')
                ? ([['Teams', Users]] as NavigationLink[])
                : []),
              ['Client requests', MessageSquareText],
              ['People directory', Search],
            ]),
            section('Manage', [
              ['My growth', Zap],
              ['Messages', MessageSquareText],
            ]),
          ];
  return (
    <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
      <div className="brand-row">
        <a className="brand" href="#" onClick={(e) => e.preventDefault()}>
          <span className="brand-symbol">
            <i />
            <i />
            <i />
          </span>
          Webflow
        </a>
        <button className="icon-plain mobile-close" onClick={() => setMobileNav(false)}>
          <X size={18} />
        </button>
      </div>
      <div className="role-switch">
        <span>{authUser ? 'YOUR ROLE' : 'PREVIEW ROLE'}</span>
        {authUser ? (
          <b className="role-badge">{role}</b>
        ) : (
          <div className="role-preview-options" aria-label="Preview role">
            {['Admin', 'Employee', 'Client'].map((item) => (
              <button
                type="button"
                className={role === item ? 'selected' : ''}
                key={item}
                onClick={() => {
                  setRole(item);
                  setView('Overview');
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>
      {navItems.map(([section, links]) => (
        <div className="side-section" key={section}>
          <div className="section-label">{section}</div>
          {links.map(([name, Icon]) => (
            <button
              key={name}
              className={`side-link ${view === name ? 'active' : ''}`}
              onClick={() => switchView(name)}
            >
              <Icon size={17} />
              {name}
              {name === 'Approvals' && unreadApprovalCount > 0 && (
                <span className="side-count">{unreadApprovalCount}</span>
              )}
              {name === 'Contracts' && unreadContractCount > 0 && (
                <span className="side-count" aria-label={`${unreadContractCount} unread contract updates`}>
                  {unreadContractCount}
                </span>
              )}
              {name === 'Invitations' && invites.length > 0 && (
                <span className="side-count">{invites.length}</span>
              )}
            </button>
          ))}
        </div>
      ))}
      <div className="sidebar-bottom">
        <button className="side-link" onClick={() => switchView('Settings')}>
          <Settings2 size={17} />
          Settings
        </button>
      </div>
    </aside>
  );
}

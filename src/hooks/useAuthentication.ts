import { useState } from 'react';

const roleLabels = { admin: 'Admin', employee: 'Employee', client: 'Client' };

// Clear the previous account's local workspace before changing sessions.
function clearCachedWorkspace() {
  ['webflow_projects', 'webflow_project_teams', 'webflow_tasks'].forEach((key) =>
    localStorage.removeItem(key),
  );
}

// Own the saved account session and sign-in/sign-out transitions.
export function useAuthentication() {
  const [role, setRole] = useState('Admin');
  const [authUser, setAuthUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('stride_user') || 'null');
    } catch {
      return null;
    }
  });

  // Persist the account and return to the overview after a successful login.
  function signIn(user, { notify, switchView, setModal }) {
    clearCachedWorkspace();
    if (location.pathname === '/documentation') history.replaceState(null, '', '/');
    setAuthUser(user);
    localStorage.setItem('stride_user', JSON.stringify(user));
    setRole(roleLabels[user.role] || 'Employee');
    setModal('');
    switchView('Overview');
    notify(`Signed in as ${user.name}`);
  }

  // Clear the saved credentials and return to the public overview.
  function signOut({ notify, setModal, setView }) {
    clearCachedWorkspace();
    localStorage.removeItem('stride_token');
    localStorage.removeItem('stride_user');
    setAuthUser(null);
    setRole('Admin');
    setModal('');
    setView('Overview');
    notify('Signed out');
  }

  return { authUser, setAuthUser, role, setRole, signIn, signOut };
}
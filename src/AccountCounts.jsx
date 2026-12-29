import { useEffect, useState } from 'react';
import { workspaceRequest } from './api/workspaceRequest';

// Show the number of accounts in each workspace role.
export default function AccountCounts() {
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    // Fetch the latest account totals for the people screen.
    const refresh = async () => {
      try {
        const body = await workspaceRequest('/admin/users?limit=1&include_total=true', {
          signal: controller.signal,
        });
        setCounts(body.counts);
        setError('');
      } catch (requestError) {
        if (!controller.signal.aborted) setError(requestError.message);
      }
    };
    refresh();
    // Account type changes are saved by PeoplePage; refresh totals after the API confirms them.
    window.addEventListener('webflow:accounts-changed', refresh);
    return () => {
      window.removeEventListener('webflow:accounts-changed', refresh);
      controller.abort();
    };
  }, []);

  if (error)
    return (
      <p className="auth-error" role="alert">
        {error}
      </p>
    );
  return (
    <div className="account-counts" aria-label="Accounts by type">
      {[
        ['All accounts', 'all'],
        ['Clients', 'client'],
        ['Employees', 'employee'],
        ['Admins', 'admin'],
      ].map(([label, key]) => (
        <div className="account-count" key={key}>
          <span>{label}</span>
          <b>{counts?.[key] ?? '—'}</b>
        </div>
      ))}
    </div>
  );
}

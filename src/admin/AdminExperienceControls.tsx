import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { Minus, Plus, Search, Zap } from 'lucide-react';

// Adjust employee experience points from the admin workspace.
export function AdminExperienceControls({ notify }) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [amounts, setAmounts] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: query,
          limit: '12',
          offset: '0',
          include_total: 'true',
        });
        const result = await workspaceRequest(`/admin/users?${params}`);
        if (active) setUsers(result.items || []);
      } catch (error) {
        if (active) notify(error.message);
      } finally {
        if (active) setLoading(false);
      }
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, notify]);

  // Apply an administrator’s change to an employee’s experience points.
  const adjust = async (user, sign) => {
    const amount = Math.max(1, Math.floor(Number(amounts[user.id]) || 10));
    setBusy(user.id);
    try {
      const updated = await workspaceRequest(`/admin/users/${user.id}/experience`, {
        method: 'PATCH',
        data: { delta: sign * amount },
      });
      setUsers((rows) => rows.map((row) => (row.id === user.id ? { ...row, ...updated } : row)));
      notify(
        `${sign > 0 ? 'Added' : 'Removed'} ${Math.abs(updated.change)} XP ${sign > 0 ? 'to' : 'from'} ${user.name}.`,
      );
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="panel admin-xp-panel">
      <div className="panel-heading">
        <div>
          <h2>Experience points</h2>
          <p>Search for any account to award or remove XP.</p>
        </div>
        <Zap size={18} />
      </div>
      <label className="directory-search admin-xp-search">
        <Search size={15} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search users by name, email, or ID"
        />
      </label>
      {loading && !users.length ? (
        <div className="admin-loading">Searching accounts…</div>
      ) : users.length ? (
        <div className="admin-xp-list">
          {users.map((user) => (
            <article className="admin-xp-row" key={user.id}>
              <Avatar id={user.id} name={user.name} image={user.profile_photo_url} />
              <span className="admin-xp-identity">
                <b>{user.name}</b>
                <small>
                  {user.role} · Level {user.level || 1} · {user.experience_points || 0} XP
                </small>
              </span>
              <label className="admin-xp-amount">
                Amount
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amounts[user.id] ?? 10}
                  onChange={(event) => setAmounts((old) => ({ ...old, [user.id]: event.target.value }))}
                />
              </label>
              <button
                className="secondary-button"
                disabled={busy === user.id}
                onClick={() => adjust(user, 1)}
              >
                <Plus size={14} /> Add XP
              </button>
              <button
                className="secondary-button xp-remove-button"
                disabled={busy === user.id}
                onClick={() => adjust(user, -1)}
              >
                <Minus size={14} /> Remove XP
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-loading">No accounts match this search.</div>
      )}
    </section>
  );
}

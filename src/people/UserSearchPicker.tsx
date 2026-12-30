import Avatar from '../components/Avatar';
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { workspaceRequest } from '../api/workspaceRequest';

const EMPTY_PEOPLE: any[] = [];

// Search for workspace people and return the selected account.
export function UserSearchPicker({
  selected,
  onSelect,
  tag = '',
  role = '',
  teamId = '',
  allowedIds = null,
  placeholder = 'Search by name or ID',
  fallback = EMPTY_PEOPLE,
  preserveSelection = false,
}) {
  const allowedIdsKey = JSON.stringify(allowedIds);
  const allowedIdList = useMemo(() => JSON.parse(allowedIdsKey), [allowedIdsKey]);
  const fallbackKey = JSON.stringify(fallback);
  const fallbackPeople = useMemo(() => JSON.parse(fallbackKey), [fallbackKey]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const token = localStorage.getItem('stride_token');
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        let rows;
        if (token) {
          const endpoint = role === 'employee' || tag ? '/employees' : '/users';
          const params = new URLSearchParams({ q: query, limit: '20' });
          if (tag) params.set('tag', tag);
          if (role) params.set('role', role);
          if (teamId) params.set('team_id', teamId);
          rows = await workspaceRequest(`${endpoint}?${params}`);
        } else {
          // Check whether a search result matches the role required by the picker.
          const roleMatch = (person) =>
            !role || person.role === role || (role === 'employee' && Boolean(person.tags?.length));
          rows = fallbackPeople.filter((person) => {
            const text =
              `${person.name} ${person.id} ${person.role} ${(person.tags || []).join(' ')}`.toLowerCase();
            return (
              (!tag || person.tags?.includes(tag)) &&
              roleMatch(person) &&
              (!query || text.includes(query.toLowerCase()))
            );
          });
        }
        if (allowedIdList)
          rows = rows.filter((person) =>
            allowedIdList.some((id) => String(id) === String(person.id)),
          );
        if (active) setResults(rows);
      } catch (e) {
        if (active) {
          setResults([]);
          setError(e.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, tag, role, teamId, token, allowedIdList, fallbackPeople]);
  return (
    <div
      className="user-search-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <div className="user-search-input-wrap">
        <Search size={16} />
        <input
          aria-label={placeholder}
          value={open ? query : selected?.name || ''}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!preserveSelection) onSelect(null);
            setOpen(true);
          }}
          placeholder={selected?.name || placeholder}
          autoComplete="off"
        />
        <small>{selected ? `#${selected.id}` : 'Name or ID'}</small>
      </div>
      {open && (
        <div className="user-search-results">
          {loading ? (
            <div className="user-search-empty">Searching people…</div>
          ) : error ? (
            <div className="user-search-empty search-error">{error}</div>
          ) : results.length ? (
            results.map((person) => (
              <button
                type="button"
                key={person.id}
                onClick={() => {
                  onSelect(person);
                  setQuery('');
                  setOpen(false);
                }}
              >
                <Avatar
                  id={person.id}
                  name={person.name}
                  image={person.profile_photo_url}
                  size="mini-avatar"
                />
                <span>
                  <b>{person.name}</b>
                  <small>
                    {person.primary_tag || person.role || 'Employee'} · ID {person.id}
                    {person.level ? ` · Lvl ${person.level}` : ''}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))
          ) : (
            <div className="user-search-empty">
              {query
                ? 'No matching people found.'
                : 'No people are available for this role yet. Ask an administrator to assign the required tag.'}
            </div>
          )}
        </div>
      )}
      {selected && (
        <button
          type="button"
          className="picker-clear"
          onClick={() => {
            onSelect(null);
            setOpen(true);
          }}
        >
          Change selection
        </button>
      )}
    </div>
  );
}

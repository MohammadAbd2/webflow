import Avatar from '../components/Avatar';
import EmptyState from '../components/EmptyState';
import { useEffect, useState } from 'react';
import { people } from '../data/people';
import { ArrowRight, Search } from 'lucide-react';
import { employeeRating } from './employeeRating';
import { workspaceRequest } from '../api/workspaceRequest';

// Search workspace people by role, skill, and delivery history.
export function PeopleDirectory({ role, apiPeople = [], openProfile }) {
  const [query, setDirectoryQuery] = useState('');
  const [filter, setFilter] = useState('All people');
  const [remoteRows, setRemoteRows] = useState(apiPeople);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const token = Boolean(localStorage.getItem('stride_token'));
  useEffect(() => {
    if (!token) {
      setRemoteRows(apiPeople);
      setLoading(false);
      setError('');
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ q: query, limit: '30' });
      if (filter === 'Product owners') params.set('tag', 'product_owner');
      if (filter === 'Scrum masters') params.set('tag', 'scrum_master');
      if (filter === 'Team members') params.set('tag', 'member');
      workspaceRequest(`/employees?${params}`)
        .then((rows) => {
          if (active) setRemoteRows(rows);
        })
        .catch((requestError) => {
          if (active) {
            setRemoteRows([]);
            setError(requestError.message);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiPeople, query, filter, token]);
  const source = token
    ? remoteRows.map((person) => [
        String(person.id),
        {
          ...person,
          initials: person.name
            .split(/\s+/)
            .map((part) => part[0])
            .slice(0, 2)
            .join('')
            .toUpperCase(),
          tone: 'blue',
          services: person.services || [],
          portfolio: person.portfolio || [],
          tags: person.tags || [],
        },
      ])
    : Object.entries(people);
  const rows = source.filter(([id, p]) => {
    const text =
      `${p.name} ${p.id} ${p.role} ${(p.services || []).join(' ')} ${(p.tags || []).join(' ')}`.toLowerCase();
    const fit =
      filter === 'All people' ||
      (filter === 'Product owners' && p.tags?.includes('product_owner')) ||
      (filter === 'Scrum masters' && p.tags?.includes('scrum_master')) ||
      (filter === 'Team members' && !p.tags?.includes('product_owner'));
    return fit && (!query || text.includes(query.toLowerCase()));
  });
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> PEOPLE & EXPERTISE
          </div>
          <h1>Find the right teammate</h1>
          <p className="lead">Browse verified skills, delivery levels, ratings, and project work.</p>
        </div>
        <label className="directory-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setDirectoryQuery(event.target.value)}
            placeholder="Search by name or ID"
          />
        </label>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="directory-filters">
        {['All people', 'Product owners', 'Scrum masters', 'Team members'].map((x) => (
          <button key={x} className={filter === x ? 'selected' : ''} onClick={() => setFilter(x)}>
            {x}
          </button>
        ))}
      </div>
      <div className="directory-grid">
        {rows.map(([id, p]) => (
          <button className="directory-card" key={id} onClick={() => openProfile(id)}>
            <div className="directory-person">
              <Avatar id={id} image={p.profile_photo_url} name={p.name} />
              <span>
                <b>{p.name}</b>
                <small>
                  {p.primary_tag || p.role} · ID {id}
                </small>
              </span>
              <span className="level-pill">Lvl {p.level}</span>
            </div>
            <div className="profile-rating">
              ★ {employeeRating(id, p.rating || 0) || 'New'} <small>project rating</small>
            </div>
            <div className="profile-services">
              {p.services.map((x) => (
                <span key={x}>{x}</span>
              ))}
            </div>
            <div className="profile-portfolio">
              <b>Recent work</b>
              <small>
                {p.portfolio.map((item) => (typeof item === 'string' ? item : item.title)).join(' · ')}
              </small>
            </div>
            <span className="profile-open">
              View profile <ArrowRight size={14} />
            </span>
          </button>
        ))}
      </div>
      {!rows.length && !loading && (
        <EmptyState
          icon={Search}
          title="No teammates found"
          text={
            query
              ? 'Try another name, employee ID, skill, or role.'
              : 'No employees have been added yet. Use the demo seeder or ask an admin to add staff.'
          }
        />
      )}
      {loading && <p className="activity-empty" role="status">Searching people…</p>}
    </>
  );
}

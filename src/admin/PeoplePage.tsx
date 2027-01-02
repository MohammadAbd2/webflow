import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import { KeyRound, Mail, Plus, Search, Tag, Trash2 } from 'lucide-react';
import { workspaceRequest } from '../api/workspaceRequest';

// Let administrators find and manage workspace accounts.
export function PeoplePage({ setView, notify }) {
  const [users, setUsers] = useState([]);
  const [tags, setTags] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reviewDrafts, setReviewDrafts] = useState({});
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageCount = Math.max(1, Math.ceil(total / 25));
  const [roleFilter, setRoleFilter] = useState('');
  const [newTag, setNewTag] = useState('');
  const [tagDrafts, setTagDrafts] = useState({});
  const [messages, setMessages] = useState({});
  const [messageOpen, setMessageOpen] = useState(null);
  const [passwordDrafts, setPasswordDrafts] = useState({});
  const [passwordOpen, setPasswordOpen] = useState(null);
  const [passwordBusy, setPasswordBusy] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const params = new URLSearchParams({
          q: query,
          limit: '25',
          offset: String((page - 1) * 25),
          include_total: 'true',
        });
        if (roleFilter) params.set('role', roleFilter);
        const [userRows, tagRows, reviewRows] = await Promise.all([
          workspaceRequest(`/admin/users?${params}`),
          workspaceRequest('/admin/tags'),
          workspaceRequest('/admin/reviews'),
        ]);
        if (active) {
          setUsers(userRows.items);
          setTotal(userRows.total);
          setTags(tagRows);
          setReviews(reviewRows);
          setReviewDrafts(
            Object.fromEntries(
              reviewRows.map((review) => [
                review.id,
                { rating: review.rating, service: review.service, comment: review.comment },
              ]),
            ),
          );
          setTagDrafts(Object.fromEntries(tagRows.map((tag) => [tag.id, tag.name])));
        }
      } catch (error) {
        if (active) notify(error.message);
      } finally {
        if (active) setBusy(false);
      }
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, roleFilter, page, notify]);
  // Save the skills and responsibilities assigned to a user.
  const updateTags = async (user, key, checked) => {
    const next = checked
      ? [...new Set([...(user.tags || []), key])]
      : user.tags.filter((tag) => tag !== key);
    try {
      const result = await workspaceRequest(`/users/${user.id}/tags`, { method: 'PATCH', data: next });
      setUsers((old) => old.map((item) => (item.id === user.id ? result : item)));
      const tagRows = await workspaceRequest('/admin/tags');
      setTags(tagRows);
      notify('User tags updated');
    } catch (error) {
      notify(error.message);
    }
  };
  // Change the account’s workspace role.
  const updateRole = async (user, role) => {
    try {
      const result = await workspaceRequest(`/admin/users/${user.id}/role`, {
        method: 'PATCH',
        data: { role },
      });
      setUsers((old) => old.map((item) => (item.id === user.id ? result : item)));
      window.dispatchEvent(new Event('webflow:accounts-changed'));
      const tagRows = await workspaceRequest('/admin/tags');
      setTags(tagRows);
      notify('Account type updated');
    } catch (error) {
      notify(error.message);
    }
  };
  // Activate or deactivate the selected account.
  const updateStatus = async (user, active) => {
    try {
      await workspaceRequest(`/admin/users/${user.id}/status`, {
        method: 'PATCH',
        data: { active },
      });
      setUsers((old) => old.map((item) => (item.id === user.id ? { ...item, active } : item)));
      notify(active ? 'Account activated' : 'Account suspended');
    } catch (error) {
      notify(error.message);
    }
  };
  // Change an account password without exposing the stored password hash or plaintext value.
  const changePassword = async (event, user) => {
    event.preventDefault();
    const draft = passwordDrafts[user.id] || { password: '', confirm: '' };
    if (draft.password !== draft.confirm) {
      notify('The passwords do not match');
      return;
    }
    setPasswordBusy(user.id);
    try {
      await workspaceRequest(`/admin/users/${user.id}/password`, {
        method: 'PATCH',
        data: { new_password: draft.password },
      });
      setPasswordDrafts((old) => ({ ...old, [user.id]: { password: '', confirm: '' } }));
      setPasswordOpen(null);
      notify(`Password changed for ${user.name}`);
    } catch (error) {
      notify(error.message);
    } finally {
      setPasswordBusy(null);
    }
  };
  // Register a new employee tag for the directory.
  const createTag = async (event) => {
    event.preventDefault();
    if (!newTag.trim()) return;
    try {
      const tag = await workspaceRequest('/admin/tags', {
        method: 'POST',
        data: { name: newTag.trim() },
      });
      setTags((old) => [...old, tag].sort((a, b) => a.name.localeCompare(b.name)));
      setTagDrafts((old) => ({ ...old, [tag.id]: tag.name }));
      setNewTag('');
      notify('Workspace tag created');
    } catch (error) {
      notify(error.message);
    }
  };
  // Save edits to an existing employee tag.
  const saveTag = async (tag) => {
    try {
      const updated = await workspaceRequest(`/admin/tags/${tag.id}`, {
        method: 'PATCH',
        data: { name: tagDrafts[tag.id] || tag.name },
      });
      setTags((old) => old.map((item) => (item.id === tag.id ? { ...item, ...updated } : item)));
      setUsers((old) =>
        old.map((user) => ({
          ...user,
          tags: user.tags.map((key) => (key === tag.key ? updated.key : key)),
        })),
      );
      notify('Tag updated');
    } catch (error) {
      notify(error.message);
    }
  };
  // Remove the selected tag from the available choices.
  const deleteTag = async (tag) => {
    if (!window.confirm(`Delete “${tag.name}” and remove it from assigned users?`)) return;
    try {
      await workspaceRequest(`/admin/tags/${tag.id}`, { method: 'DELETE' });
      setTags((old) => old.filter((item) => item.id !== tag.id));
      setUsers((old) =>
        old.map((user) => ({ ...user, tags: user.tags.filter((key) => key !== tag.key) })),
      );
      notify('Tag deleted');
    } catch (error) {
      notify(error.message);
    }
  };
  // Save the administrator’s corrections to a project review.
  const saveReview = async (review) => {
    const draft = reviewDrafts[review.id] || review;
    try {
      const updated = await workspaceRequest(`/admin/reviews/${review.id}`, {
        method: 'PATCH',
        data: draft,
      });
      setReviews((old) => old.map((item) => (item.id === review.id ? { ...item, ...updated } : item)));
      notify('Review updated');
    } catch (error) {
      notify(error.message);
    }
  };
  // Remove a review from the moderation list after deletion.
  const deleteReview = async (review) => {
    if (!window.confirm(`Delete the review for ${review.employee_name}?`)) return;
    try {
      await workspaceRequest(`/admin/reviews/${review.id}`, { method: 'DELETE' });
      setReviews((old) => old.filter((item) => item.id !== review.id));
      notify('Review removed');
    } catch (error) {
      notify(error.message);
    }
  };
  // Send an administrative message to the selected account.
  const messageUser = async (user) => {
    const body = (messages[user.id] || '').trim();
    if (!body) return;
    try {
      await workspaceRequest('/messages/conversations', {
        method: 'POST',
        data: {
            recipient_id: user.id,
            subject: 'Message from Webflow administration',
            first_message: body,
        },
      });
      setMessageOpen(null);
      setMessages((old) => ({ ...old, [user.id]: '' }));
      setView('Messages');
      notify(`Message sent to ${user.name}`);
    } catch (error) {
      notify(error.message);
    }
  };
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> WORKSPACE ADMINISTRATION
          </div>
          <h1>People & access</h1>
          <p className="lead">Manage account types, employee tags, access, and direct contact.</p>
        </div>
        <button className="secondary-button" onClick={() => setView('People directory')}>
          <Search size={15} /> Open directory
        </button>
      </div>
      <div className="admin-management-grid">
        <section className="panel admin-tags-panel">
          <div className="panel-heading">
            <div>
              <h2>Employee tags</h2>
              <p>Tags grant product owner and scrum master capabilities.</p>
            </div>
            <Tag size={18} />
          </div>
          <form className="admin-tag-create" onSubmit={createTag}>
            <input
              value={newTag}
              onChange={(event) => setNewTag(event.target.value)}
              placeholder="Create a tag, e.g. QA lead"
              aria-label="New employee tag"
            />
            <button className="primary-button" type="submit">
              <Plus size={15} /> Add tag
            </button>
          </form>
          <div className="admin-tag-list">
            {tags.map((tag) => (
              <div className="admin-tag-row" key={tag.id}>
                <input
                  value={tagDrafts[tag.id] ?? tag.name}
                  onChange={(event) => setTagDrafts((old) => ({ ...old, [tag.id]: event.target.value }))}
                />
                <code>{tag.key}</code>
                <small>{tag.user_count} assigned</small>
                <button className="secondary-button small-button" onClick={() => saveTag(tag)}>
                  Save
                </button>
                <button
                  className="icon-square danger-icon"
                  aria-label={`Delete ${tag.name}`}
                  onClick={() => deleteTag(tag)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </section>
        <section className="panel admin-accounts-panel">
          <div className="panel-heading">
            <div>
              <h2>Accounts</h2>
              <p>Set account type, capabilities, and active status.</p>
            </div>
            <span className="count-bubble">{users.length}</span>
          </div>
          <div className="admin-account-filters">
            <label className="directory-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => {
                  setPage(1);
                  setQuery(event.target.value);
                }}
                placeholder="Search name, email, or user ID"
              />
            </label>
            <select
              value={roleFilter}
              onChange={(event) => {
                setPage(1);
                setRoleFilter(event.target.value);
              }}
            >
              <option value="">All account types</option>
              <option value="client">Clients</option>
              <option value="employee">Employees</option>
              <option value="admin">Admins</option>
            </select>
          </div>
          {busy && !users.length ? (
            <div className="admin-loading">Loading accounts…</div>
          ) : (
            <div className="admin-user-list">
              {users.map((user) => (
                <article className={`admin-user-row ${user.active ? '' : 'suspended'}`} key={user.id}>
                  <div className="admin-user-heading">
                    <Avatar id={user.id} name={user.name} image={user.profile_photo_url} />
                    <span>
                      <b>{user.name}</b>
                      <small>
                        {user.email} · ID {user.id}
                        {user.organization_name ? ` · ${user.organization_name}` : null}
                        {user.phone_number ? ` · ${user.phone_number}` : null}
                      </small>
                    </span>
                    <select
                      aria-label={`Account type for ${user.name}`}
                      value={user.role}
                      onChange={(event) => updateRole(user, event.target.value)}
                    >
                      <option value="client">Client</option>
                      <option value="employee">Employee</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button
                      className="secondary-button admin-message-toggle"
                      onClick={() => setMessageOpen(messageOpen === user.id ? null : user.id)}
                    >
                      <Mail size={14} /> Message
                    </button>
                    <button
                      className="secondary-button admin-password-toggle"
                      onClick={() => {
                        setPasswordDrafts({});
                        setPasswordOpen((current) => (current === user.id ? null : user.id));
                      }}
                    >
                      <KeyRound size={14} /> Password
                    </button>
                    <button
                      className={`secondary-button account-status ${user.active ? '' : 'activate'}`}
                      onClick={() => updateStatus(user, !user.active)}
                    >
                      {user.active ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                  {user.role === 'employee' && (
                    <div className="admin-user-tags">
                      {tags.map((tag) => (
                        <label key={tag.id}>
                          <input
                            type="checkbox"
                            checked={user.tags.includes(tag.key)}
                            onChange={(event) => updateTags(user, tag.key, event.target.checked)}
                          />
                          {tag.name}
                        </label>
                      ))}
                    </div>
                  )}
                  {messageOpen === user.id && (
                    <div className="admin-message-compose">
                      <textarea
                        rows={2}
                        value={messages[user.id] || ''}
                        onChange={(event) =>
                          setMessages((old) => ({ ...old, [user.id]: event.target.value }))
                        }
                        placeholder={`Write a direct message to ${user.name}…`}
                      />
                      <button className="primary-button" onClick={() => messageUser(user)}>
                        <Mail size={14} /> Send message
                      </button>
                    </div>
                  )}
                  {passwordOpen === user.id && (
                    <form className="admin-password-compose" onSubmit={(event) => changePassword(event, user)}>
                      <label>
                        New password
                        <input
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={256}
                          required
                          value={passwordDrafts[user.id]?.password || ''}
                          onChange={(event) =>
                            setPasswordDrafts((old) => ({
                              ...old,
                              [user.id]: { ...old[user.id], password: event.target.value },
                            }))
                          }
                        />
                      </label>
                      <label>
                        Confirm password
                        <input
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={256}
                          required
                          value={passwordDrafts[user.id]?.confirm || ''}
                          onChange={(event) =>
                            setPasswordDrafts((old) => ({
                              ...old,
                              [user.id]: { ...old[user.id], confirm: event.target.value },
                            }))
                          }
                        />
                      </label>
                      <button className="primary-button" type="submit" disabled={passwordBusy === user.id}>
                        <KeyRound size={14} /> {passwordBusy === user.id ? 'Saving…' : 'Save password'}
                      </button>
                    </form>
                  )}
                </article>
              ))}
              {!busy && !users.length && (
                <div className="admin-loading">No accounts match this search.</div>
              )}
            </div>
          )}
          <nav className="people-pagination" aria-label="User pages">
            <button
              className="secondary-button"
              disabled={busy || page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>
            <span aria-live="polite">
              Page {page} of {pageCount} · {total} users
            </span>
            <button
              className="secondary-button"
              disabled={busy || page >= pageCount}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </nav>
        </section>
      </div>
      <section className="panel admin-reviews-panel">
        <div className="panel-heading">
          <div>
            <h2>Client service reviews</h2>
            <p>Edit ratings or remove reviews that violate workspace standards.</p>
          </div>
          <span className="count-bubble">{reviews.length}</span>
        </div>
        {reviews.length ? (
          <div className="admin-review-list">
            {reviews.map((review) => {
              const draft = reviewDrafts[review.id] || review;
              return (
                <article className="admin-review-row" key={review.id}>
                  <div className="admin-review-context">
                    <b>
                      {review.employee_name} · {review.service}
                    </b>
                    <small>
                      {review.client_name} · {review.project_name}
                    </small>
                  </div>
                  <label>
                    Rating
                    <select
                      value={draft.rating}
                      onChange={(event) =>
                        setReviewDrafts((old) => ({
                          ...old,
                          [review.id]: { ...draft, rating: Number(event.target.value) },
                        }))
                      }
                    >
                      {[1, 2, 3, 4, 5].map((value) => (
                        <option key={value} value={value}>
                          {value} / 5
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Service
                    <input
                      value={draft.service}
                      onChange={(event) =>
                        setReviewDrafts((old) => ({
                          ...old,
                          [review.id]: { ...draft, service: event.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="admin-review-comment">
                    Client comment
                    <textarea
                      rows={2}
                      value={draft.comment}
                      onChange={(event) =>
                        setReviewDrafts((old) => ({
                          ...old,
                          [review.id]: { ...draft, comment: event.target.value },
                        }))
                      }
                    />
                  </label>
                  <button className="secondary-button small-button" onClick={() => saveReview(review)}>
                    Save review
                  </button>
                  <button
                    className="icon-square danger-icon"
                    aria-label="Delete review"
                    onClick={() => deleteReview(review)}
                  >
                    <Trash2 size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="admin-loading">No project reviews to moderate yet.</div>
        )}
      </section>
    </>
  );
}

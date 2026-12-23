import Avatar from '../components/Avatar';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ClientProfileSettings } from './ClientProfileSettings';

// Edit account details and personal workspace preferences.
export function SettingsPage({ saveProfilePhoto, role, authUser, onSignIn, onSave }) {
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Validate the selected image and report the upload result.
  async function savePhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ error: true, text: 'Profile photos must be 5 MB or smaller.' });
      return;
    }
    setPhotoBusy(true);
    setFeedback(null);
    try {
      await saveProfilePhoto(file);
      setFeedback({ text: 'Profile photo updated and shared with your team.' });
    } catch (error) {
      setFeedback({ error: true, text: error.message });
    } finally {
      setPhotoBusy(false);
      event.target.value = '';
    }
  }

  // Check the password confirmation before updating account details.
  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = fields.get('new_password');
    if (password !== fields.get('confirm_password')) {
      setFeedback({ error: true, text: 'The new passwords do not match.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: fields.get('username').trim() || null,
          email: fields.get('email').trim(),
          current_password: fields.get('current_password'),
          new_password: password || null,
        }),
      });
      const user = await response.json();
      if (!response.ok)
        throw new Error(
          typeof user.detail === 'string' ? user.detail : 'Check your username, email, and password.',
        );
      onSave(user);
      form.reset();
      setFeedback({ text: 'Account settings saved.' });
    } catch (error) {
      setFeedback({ error: true, text: error.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="welcome-row">
        <div>
          <h1>Settings</h1>
          <p className="lead">Manage your sign-in details.</p>
        </div>
      </div>
      <section className="panel settings-content account-settings">
        <div className="account-settings-heading">
          <span className="account-settings-icon">
            <ShieldCheck size={21} />
          </span>
          <div>
            <h2>Account settings</h2>
            {authUser && (
              <p>
                {authUser.name} · {role}
              </p>
            )}
          </div>
        </div>
        {!authUser ? (
          <>
            <p>Sign in to manage your username, email, and password.</p>
            <button className="primary-button" onClick={onSignIn}>
              Sign in
            </button>
          </>
        ) : authUser.active === false ? (
          <p role="status">This account is suspended. Contact workspace support for help.</p>
        ) : (
          <form onSubmit={save}>
            <div className="settings-photo-row">
              <Avatar
                id={authUser.id}
                name={authUser.name}
                image={authUser.profile_photo_url}
                size="profile-large-avatar"
              />
              <div>
                <b>Profile picture</b>
                <small>
                  Shown on your account and to your project teammates. JPEG, PNG, GIF, or WebP · up to 5
                  MB.
                </small>
                <label className="photo-upload">
                  {photoBusy ? 'Uploading…' : 'Upload profile picture'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    disabled={photoBusy}
                    onChange={savePhoto}
                  />
                </label>
              </div>
            </div>
            <div className="account-fields">
              <label className="settings-field">
                Username
                <input
                  name="username"
                  autoComplete="username"
                  defaultValue={authUser.username || ''}
                  maxLength={160}
                  pattern="[A-Za-z0-9_.\-]{2,160}"
                />
                <small>Use letters, numbers, periods, underscores, or hyphens.</small>
              </label>
              <label className="settings-field">
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  defaultValue={authUser.email}
                />
              </label>
            </div>
            <fieldset>
              <legend>Password</legend>
              <p>Leave the new password fields empty to keep your current password.</p>
              <div className="account-fields">
                <label className="settings-field">
                  New password
                  <input
                    name="new_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={256}
                  />
                </label>
                <label className="settings-field">
                  Confirm new password
                  <input
                    name="confirm_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={256}
                  />
                </label>
              </div>
            </fieldset>
            <div className="settings-form-footer">
              <label className="settings-field">
                Current password
                <input
                  name="current_password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
                <small>Required to save changes.</small>
              </label>
              <button className="primary-button" disabled={busy}>
                {busy ? 'Saving…' : 'Save changes'}
              </button>
            </div>
            {feedback && (
              <p
                className={feedback.error ? 'auth-error' : 'settings-success'}
                role={feedback.error ? 'alert' : 'status'}
              >
                {feedback.text}
              </p>
            )}
          </form>
        )}
      </section>
      {authUser?.role === 'client' && authUser.active !== false && (
        <ClientProfileSettings user={authUser} onSave={onSave} />
      )}
    </>
  );
}

import Avatar from '../components/Avatar';
import { useState } from 'react';
import { ArrowRight, LogOut, Settings2, X } from 'lucide-react';
import { readApiResponse, responseErrorMessage } from '../api/readApiResponse.js';

// Handle account sign-in, registration, and account actions.
export function LoginModal({ close, authUser, onLogin, onLogout, onSettings, initialRegister = false }) {
  const [register, setRegister] = useState(initialRegister);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Sign in or register using the fields from the active form.
  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const payload = register
      ? {
          name: fd.get('name'),
          email: fd.get('email'),
          password: fd.get('password'),
          role: fd.get('role'),
        }
      : { email: fd.get('email'), password: fd.get('password') };
    try {
      const res = await fetch(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readApiResponse(res);
      if (!res.ok) throw new Error(responseErrorMessage(res, data, 'Unable to sign in'));
      if (!data?.access_token || !data?.user)
        throw new Error('The server returned an invalid sign-in response. Please try again.');
      localStorage.setItem('stride_token', data.access_token);
      onLogin(data.user);
    } catch (err) {
      setError(
        err.message === 'Failed to fetch'
          ? 'Cannot reach the API. Start the Docker stack or the FastAPI server, then try again.'
          : err.message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal-card auth-modal">
        <div className="modal-heading">
          <div>
            <span className="modal-eyebrow">WEBFLOW PROJECT WORKSPACE</span>
            <h2>{authUser ? 'Your account' : register ? 'Create your account' : 'Welcome back'}</h2>
            <p>
              {authUser
                ? `${authUser.name} · ${authUser.role}`
                : register
                  ? 'Create a client or employee account to get started.'
                  : 'Sign in securely to your project workspace.'}
            </p>
          </div>
          <button className="icon-plain" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {authUser ? (
          <div className="auth-account">
            <Avatar id={authUser.id} name={authUser.name} image={authUser.profile_photo_url} />
            <span>
              <b>{authUser.name}</b>
              <small>{authUser.email}</small>
            </span>
            <button className="secondary-button" onClick={onSettings}>
              <Settings2 size={14} /> Settings
            </button>
            <button className="secondary-button" onClick={onLogout}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            {register && (
              <label className="form-label">
                Full name
                <input autoFocus required name="name" placeholder="Your name" />
              </label>
            )}
            <label className="form-label">
              {register ? 'Email address' : 'Email or username'}
              <input
                key={String(register)}
                required
                name="email"
                type={register ? 'email' : 'text'}
                autoComplete={register ? 'email' : 'username'}
                placeholder={register ? 'you@company.com' : 'Email or username'}
                autoFocus={!register}
              />
            </label>
            <label className="form-label">
              Password
              <input
                required
                name="password"
                type="password"
                minLength={register ? 8 : undefined}
                autoComplete={register ? 'new-password' : 'current-password'}
              />
            </label>
            {register && (
              <label className="form-label">
                Account type
                <select name="role">
                  <option value="client">Client</option>
                  <option value="employee">Employee</option>
                </select>
              </label>
            )}
            {error && <div className="auth-error">{error}</div>}
            <button type="submit" className="primary-button auth-submit" disabled={busy}>
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'} <ArrowRight size={15} />
            </button>
            <p className="auth-switch">
              {register ? 'Already have an account?' : 'New to Webflow?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setRegister(!register);
                  setError('');
                }}
              >
                {register ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

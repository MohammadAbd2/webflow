import { useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';

// Show editable business details for the signed-in client.
export function ClientProfileSettings({ user, onSave }) {
  const [organization, setOrganization] = useState(user.organization_name || '');
  const [phone, setPhone] = useState(user.phone_number || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  // Submit the client’s changes and refresh the account details.
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await workspaceRequest('/auth/client-profile', {
        method: 'PATCH',
        data: { organization_name: organization, phone_number: phone },
      });
      onSave(updated);
      setOrganization(updated.organization_name || '');
      setPhone(updated.phone_number || '');
      setFeedback({ text: 'Client profile saved.' });
    } catch (error: any) {
      setFeedback({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-content account-settings client-profile-settings">
      <h2>Client profile</h2>
      <p>
        Your organization name appears on project requests. Your telephone number is visible to you and
        administrators.
      </p>
      <form onSubmit={save}>
        <div className="account-fields">
          <label className="settings-field">
            Organization name
            <input
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              maxLength={160}
              autoComplete="organization"
            />
          </label>
          <label className="settings-field">
            Telephone number
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={40}
              type="tel"
              autoComplete="tel"
            />
          </label>
        </div>
        <div className="workflow-actions">
          <button className="primary-button" disabled={busy}>
            {busy ? 'Saving…' : 'Save profile'}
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
    </section>
  );
}

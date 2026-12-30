import { ShieldCheck } from 'lucide-react';

// Collect the reason an administrator should consider cancelling the project.
export function CancellationFields() {
  return (
    <>
      <label className="form-label">
        Reason for the request
        <textarea
          required
          name="reason"
          rows={4}
          minLength={5}
          placeholder="Share a few details to help the admin review your request…"
          autoFocus
        />
      </label>
      <div className="form-note">
        <ShieldCheck size={16} />
        <span>
          The project will not be cancelled immediately. Your work remains active until an admin reviews
          this request.
        </span>
      </div>
    </>
  );
}

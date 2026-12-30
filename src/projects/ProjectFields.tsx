import { UserSearchPicker } from '../people/UserSearchPicker';
import { people } from '../data/people';
import { StepsEditor } from './StepsEditor';

// Collect the project brief, client, owner and delivery steps.
export function ProjectFields({
  authUser,
  role,
  selectedClient,
  setSelectedClient,
  previewClient,
  setPreviewClient,
  ownerMode,
  setOwnerMode,
  selectedOwner,
  setSelectedOwner,
  projectSteps,
  setProjectSteps,
}) {
  return (
    <>
      <label className="form-label">
        Project name
        <input required name="name" placeholder="e.g. Customer portal" autoFocus />
      </label>
      {authUser && role !== 'Client' ? (
        <div className="form-label">
          Client account
          <UserSearchPicker
            selected={selectedClient}
            onSelect={setSelectedClient}
            role="client"
            placeholder="Search clients by name or ID…"
          />
          <input type="hidden" name="clientId" value={selectedClient?.id || ''} />
        </div>
      ) : (
        <label className="form-label">
          Client or organisation
          <input
            name="client"
            placeholder="Client company name"
            value={authUser?.organization_name || authUser?.name || previewClient}
            readOnly={!!authUser}
            onChange={authUser ? undefined : (event) => setPreviewClient(event.target.value)}
          />
        </label>
      )}
      <label className="form-label">
        What are we building?
        <textarea name="description" rows={2} placeholder="A short description of the project scope…" />
      </label>
      {role === 'Client' ? (
        <>
          <label className="form-label">
            How should we find your product owner?
            <select
              name="ownerSelection"
              value={ownerMode}
              onChange={(e) => setOwnerMode(e.target.value)}
            >
              <option value="request">Post a request to product owners</option>
              <option value="specific">Choose a specific product owner</option>
            </select>
          </label>
          {ownerMode === 'specific' && (
            <div className="form-label">
              Choose product owner
              <UserSearchPicker
                selected={selectedOwner}
                onSelect={setSelectedOwner}
                tag="product_owner"
                role="employee"
                placeholder="Search product owners by name or ID…"
                fallback={Object.entries(people).map(([id, person]) => ({ ...person, id }))}
              />
              <input type="hidden" name="requestedOwnerId" value={selectedOwner?.id || ''} />
            </div>
          )}
          <label className="form-label">
            Target delivery
            <input name="due" type="date" />
          </label>
          <label className="form-label">
            Add a note for product owners
            <textarea
              name="requestComment"
              rows={2}
              placeholder="Describe what you need or ask a question…"
            />
          </label>
        </>
      ) : (
        <div className="form-row">
          <div className="form-label">
            Project owner
            <UserSearchPicker
              selected={selectedOwner}
              onSelect={setSelectedOwner}
              tag="product_owner"
              role="employee"
              placeholder="Search by name or ID…"
              fallback={Object.entries(people).map(([id, person]) => ({ ...person, id }))}
            />
            <input type="hidden" name="ownerId" value={selectedOwner?.id || ''} />
          </div>
          <label className="form-label">
            Target delivery
            <input name="due" type="date" />
          </label>
        </div>
      )}
      <div className="form-label">
        Delivery steps
        <span className="form-hint">Tailor the visible milestones; you can change them later.</span>
        <StepsEditor steps={projectSteps} setSteps={setProjectSteps} />
      </div>
    </>
  );
}

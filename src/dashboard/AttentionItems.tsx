import { Check, ChevronRight, FileText, Users, X } from 'lucide-react';

// Collect the approvals and project updates that need a response.
export function AttentionItems({ projects, contracts, cancellationRequests, onNavigate, live }) {
  if (!live)
    return (
      <div className="attention-list">
        <button className="attention-item" onClick={() => onNavigate('Approvals')}>
          <span className="attention-icon amber-bg">
            <Users size={17} />
          </span>
          <span>
            <b>Project team setup</b>
            <small>Preview sample · sign in for live approvals</small>
          </span>
          <ChevronRight size={16} />
        </button>
        <button className="attention-item" onClick={() => onNavigate('Contracts')}>
          <span className="attention-icon violet-bg">
            <FileText size={17} />
          </span>
          <span>
            <b>Contract review</b>
            <small>Preview sample · sign in for stored contracts</small>
          </span>
          <ChevronRight size={16} />
        </button>
      </div>
    );
  const items = [
    ...projects
      .filter((project) => project.teamSetupStatus === 'Pending admin approval')
      .map((project) => ({
        key: `p${project.id}`,
        title: 'Project setup needs review',
        body: project.name,
        target: 'Approvals',
        icon: Users,
        tint: 'amber-bg',
      })),
    ...contracts
      .filter((contract) => ['pending_admin_review', 'amendment_requested'].includes(contract.status))
      .map((contract) => ({
        key: `c${contract.id}`,
        title: 'Contract needs review',
        body: `${contract.project_name} · ${contract.filename}`,
        target: 'Contracts',
        icon: FileText,
        tint: 'violet-bg',
      })),
    ...cancellationRequests.map((request) => ({
      key: `x${request.id}`,
      title: 'Cancellation request',
      body: `Project #${request.project_id}`,
      target: 'Approvals',
      icon: X,
      tint: 'blue-bg',
    })),
  ];
  return (
    <div className="attention-list">
      {items.slice(0, 4).map((item) => (
        <button className="attention-item" key={item.key} onClick={() => onNavigate(item.target)}>
          <span className={`attention-icon ${item.tint}`}>
            <item.icon size={17} />
          </span>
          <span>
            <b>{item.title}</b>
            <small>{item.body}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {!items.length && (
        <div className="activity-item">
          <span className="activity-icon">
            <Check size={16} />
          </span>
          <div>
            <p>Nothing needs your attention.</p>
            <small>New approvals and requests will show here.</small>
          </div>
        </div>
      )}
    </div>
  );
}

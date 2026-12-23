// Give empty lists a consistent icon, heading, and explanation.
export default function EmptyState({ icon: Icon, title, text }) {
  return (
    <div className="empty-state">
      <Icon size={24} />
      <b>{title}</b>
      <span>{text}</span>
    </div>
  );
}

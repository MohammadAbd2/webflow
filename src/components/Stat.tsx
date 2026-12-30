// Display a dashboard metric and optionally make the card a navigation button.
export default function Stat({
  icon: Icon,
  tint,
  label,
  value,
  trend,
  alert = false,
  onClick = undefined,
}) {
  const Card = onClick ? 'button' : 'div';
  return (
    <Card className="stat-card" type={onClick ? 'button' : undefined} onClick={onClick}>
      <div className={`stat-icon ${tint}`}>
        <Icon size={18} />
      </div>
      <div className="stat-label">
        {label}
        {alert && <span className="stat-alert">Needs action</span>}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-trend">{trend}</div>
    </Card>
  );
}

import Avatar from '../components/Avatar';

// Summarize completed work by project participant.
export function ProjectContributionChart({ tasks, apiPeople }) {
  const totals = new Map();
  for (const task of tasks.filter((item) => item.status === 'Done')) {
    const id = String(task.assignee ?? 'unassigned');
    const row = totals.get(id) || {
      id,
      name:
        task.assigneeName || apiPeople.find((person) => String(person.id) === id)?.name || 'Unassigned',
      points: 0,
      tasks: 0,
    };
    row.points += Number(task.points || 0);
    row.tasks++;
    totals.set(id, row);
  }
  const peopleTotals = [...totals.values()].sort((a, b) => b.points - a.points);
  const max = Math.max(1, ...peopleTotals.map((person) => person.points));
  return (
    <section className="panel project-contribution-panel">
      <div className="panel-heading">
        <div>
          <span className="chart-kicker">TEAM DELIVERY</span>
          <h2>Project contribution points</h2>
          <p>Story points completed by each teammate across this project.</p>
        </div>
      </div>
      {peopleTotals.length ? (
        peopleTotals.map((person, index) => (
          <div className="contributor-chart-row" key={person.id}>
            <span className={`chart-color chart-color-${index % 5}`} />
            <Avatar id={person.id} name={person.name} size="mini-avatar" />
            <span className="contributor-chart-name">{person.name}</span>
            <span className="contributor-chart-bar">
              <i
                className={`chart-bar-${index % 5}`}
                style={{ width: `${(person.points / max) * 100}%` }}
              />
            </span>
            <b>
              {person.points} pts · {person.tasks} tasks
            </b>
          </div>
        ))
      ) : (
        <p className="activity-empty">Completed task points will appear here for the project team.</p>
      )}
    </section>
  );
}

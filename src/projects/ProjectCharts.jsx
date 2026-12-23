import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import { workspaceRequest } from '../api/workspaceRequest';
import { CalendarDays } from 'lucide-react';
import { SprintReviewForm } from '../sprints/SprintReviewForm';

// Show project delivery trends using the project’s task history.
export function ProjectCharts({ project, tasks, apiPeople, readOnly = false }) {
  const [sprints, setSprints] = useState([]);
  const [sprintId, setSprintId] = useState('');
  const [error, setError] = useState('');
  const [hoveredPoint, setHoveredPoint] = useState(null);
  useEffect(() => {
    if (!project.serverId) return;
    let active = true;
    workspaceRequest(`/projects/${project.serverId}/sprints`)
      .then((rows) => {
        if (!active) return;
        const normalized = rows.map((row) => ({ ...row, start: row.start_date, end: row.end_date }));
        setSprints(normalized);
        setSprintId((current) =>
          normalized.some((row) => String(row.id) === String(current))
            ? current
            : String(normalized[0]?.id || ''),
        );
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [project.serverId]);
  const sprint = sprints.find((row) => String(row.id) === String(sprintId));
  const sprintTasks = tasks.filter((task) => String(task.sprintId) === String(sprintId));

  // Read story points as a number so totals use addition.
  const points = (task) => Number(task.points || 0);
  const totalPoints = sprintTasks.reduce((sum, task) => sum + points(task), 0);
  const completed = sprintTasks.filter((task) => task.status === 'Done');
  const completedPoints = completed.reduce((sum, task) => sum + points(task), 0);
  const dates = [];
  if (sprint?.start && sprint?.end) {
    const start = new Date(`${sprint.start}T12:00:00Z`),
      end = new Date(`${sprint.end}T12:00:00Z`);
    for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1))
      dates.push(cursor.toISOString().slice(0, 10));
  }

  // Estimate four hours per point when a task has no time estimate.
  const hours = (task) => Number(task.estimatedHours || points(task) * 4);
  const totalHours = sprintTasks.reduce((sum, task) => sum + hours(task), 0);
  const completedHours = completed.reduce((sum, task) => sum + hours(task), 0);

  // Find the calendar date when a task was completed.
  const completionDate = (task) => {
    const date = String(task.completedAt || '').slice(0, 10);
    return task.status === 'Done' ? date || sprint.start : null;
  };

  // Select tasks finished on one day for the daily chart.
  const completedOn = (date) => completed.filter((task) => completionDate(task) === date);

  // Select tasks completed by the end of the chosen day.
  const completedBy = (date) =>
    completed.filter((task) => completionDate(task) && completionDate(task) <= date);
  const remainingTaskValues = dates.map((date) => sprintTasks.length - completedBy(date).length);
  const idealValues = dates.map(
    (_, index) => sprintTasks.length * (dates.length > 1 ? 1 - index / (dates.length - 1) : 0),
  );
  const maxTasks = Math.max(1, sprintTasks.length),
    taskAxisStep = Math.max(1, Math.ceil(maxTasks / 4)),
    taskAxisValues = Array.from(
      { length: Math.floor(maxTasks / taskAxisStep) + 1 },
      (_, index) => index * taskAxisStep,
    );
  if (taskAxisValues.at(-1) !== maxTasks) taskAxisValues.push(maxTasks);
  const width = Math.max(680, dates.length * 48),
    height = 300,
    pad = { left: 58, right: 20, top: 22, bottom: 48 };

  // Convert a date index to a horizontal position inside the plot.
  const chartX = (index) =>
    pad.left + (dates.length > 1 ? index / (dates.length - 1) : 0) * (width - pad.left - pad.right);

  // Scale a task count to the chart height, with zero at the bottom.
  const chartY = (value) => height - pad.bottom - (value / maxTasks) * (height - pad.top - pad.bottom);
  const polyline = remainingTaskValues
    .map((value, index) => `${chartX(index)},${chartY(value)}`)
    .join(' ');
  const idealPolyline = idealValues.map((value, index) => `${chartX(index)},${chartY(value)}`).join(' ');
  const projectCompleted = tasks.filter((task) => task.status === 'Done');
  const projectRemainingHours = tasks
    .filter((task) => task.status !== 'Done')
    .reduce((sum, task) => sum + hours(task), 0);
  const projectProgress = tasks.length ? Math.round((projectCompleted.length / tasks.length) * 100) : 0;
  const deliveryDate = project.due && project.due !== 'TBD' ? project.due : null;
  const deliveryState = project.completedAt
    ? 'Completed'
    : deliveryDate && deliveryDate < new Date().toISOString().slice(0, 10)
      ? 'Past target'
      : deliveryDate
        ? 'Target date'
        : 'Not scheduled';
  const byPerson = new Map();
  for (const task of completed) {
    const key = String(task.assignee ?? 'unassigned');
    const row = byPerson.get(key) || {
      id: key,
      name:
        task.assigneeName || apiPeople.find((person) => String(person.id) === key)?.name || 'Unassigned',
      points: 0,
      tasks: 0,
    };
    row.points += points(task);
    row.tasks++;
    byPerson.set(key, row);
  }
  const contributors = [...byPerson.values()].sort((a, b) => b.points - a.points);

  // Update the chart’s sprint data after a review is saved.
  const saveSprintReview = (result) => {
    if (result.sprints)
      setSprints(result.sprints.map((row) => ({ ...row, start: row.start_date, end: row.end_date })));
    else
      setSprints((rows) =>
        rows.map((row) =>
          row.id === result.id
            ? { ...row, ...result, start: result.start_date, end: result.end_date }
            : row,
        ),
      );
  };
  return (
    <div className="project-charts">
      <section className="panel project-delivery-forecast">
        <div className="project-forecast-icon">
          <CalendarDays size={20} />
        </div>
        <div className="project-forecast-copy">
          <span>PROJECT DELIVERY FORECAST</span>
          <h2>{deliveryDate || 'Delivery date not set'}</h2>
          <p>
            {project.completedAt
              ? 'Project completed'
              : deliveryDate
                ? `${projectRemainingHours.toFixed(1)} estimated hours remain across the project`
                : 'Add a target date to share the expected delivery timing with the client.'}
          </p>
        </div>
        <div className="project-forecast-progress">
          <div>
            <span>
              {projectCompleted.length} of {tasks.length} tasks complete
            </span>
            <b>{projectProgress}%</b>
          </div>
          <span className="project-forecast-track">
            <i style={{ width: `${projectProgress}%` }} />
          </span>
          <small className={`forecast-status ${deliveryState.toLowerCase().replaceAll(' ', '-')}`}>
            {deliveryState}
          </small>
        </div>
      </section>
      <section className="panel chart-panel">
        <div className="panel-heading">
          <div>
            <span className="chart-kicker">SPRINT ANALYTICS</span>
            <h2>Sprint tracking</h2>
            <p>See how completed tasks change the sprint workload day by day.</p>
          </div>
          <label className="chart-sprint-select">
            Choose sprint
            <select
              value={sprintId}
              onChange={(event) => {
                setSprintId(event.target.value);
                setHoveredPoint(null);
              }}
            >
              <option value="">Select a sprint</option>
              {sprints.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        {!sprint && (
          <p className="activity-empty">
            {error
              ? 'Sprint charts could not be loaded.'
              : 'Create a sprint to start tracking project delivery.'}
          </p>
        )}
        {sprint && (
          <>
            <div className="chart-metrics">
              <article>
                <small>Planned effort</small>
                <b>{totalHours.toFixed(1)} hours</b>
              </article>
              <article>
                <small>Remaining effort</small>
                <b>{Math.max(0, totalHours - completedHours).toFixed(1)} hours</b>
              </article>
              <article>
                <small>Story points</small>
                <b>
                  {completedPoints} / {totalPoints}
                </b>
              </article>
              <article>
                <small>Tasks completed</small>
                <b>
                  {completed.length} / {sprintTasks.length}
                </b>
              </article>
            </div>
            <section className="chart-surface burndown-surface">
              <div className="chart-section-title">
                <div>
                  <b>Burndown · tasks remaining</b>
                  <span>Daily remaining tasks based on their completion dates.</span>
                </div>
                <span>
                  {sprint.name} · {sprint.start} to {sprint.end}
                </span>
              </div>
              {!dates.length || !sprintTasks.length ? (
                <p className="activity-empty">
                  Add sprint tasks and set valid sprint dates to populate this chart.
                </p>
              ) : (
                <>
                  <div className="burndown-chart-scroll">
                    <svg
                      className="burndown-chart"
                      viewBox={`0 0 ${width} ${height}`}
                      role="img"
                      aria-label={`Tasks remaining in ${sprint.name} by date`}
                    >
                      <text
                        x="15"
                        y={height / 2}
                        className="chart-axis-title"
                        transform={`rotate(-90 15 ${height / 2})`}
                      >
                        Tasks remaining
                      </text>
                      {taskAxisValues.map((value) => (
                        <g key={value}>
                          <line
                            x1={pad.left}
                            y1={chartY(value)}
                            x2={width - pad.right}
                            y2={chartY(value)}
                            className="chart-gridline"
                          />
                          <text
                            x={pad.left - 8}
                            y={chartY(value) + 4}
                            textAnchor="end"
                            className="chart-axis-label"
                          >
                            {value}
                          </text>
                        </g>
                      ))}
                      <polyline points={idealPolyline} className="chart-ideal" />
                      <polyline points={polyline} className="chart-actual" />
                      {remainingTaskValues.map((value, index) => {
                        const daily = completedOn(dates[index]);
                        return (
                          <g
                            key={dates[index]}
                            className={`chart-day-point ${hoveredPoint === index ? 'selected' : ''}`}
                            onMouseEnter={() => setHoveredPoint(index)}
                            onFocus={() => setHoveredPoint(index)}
                          >
                            <circle
                              cx={chartX(index)}
                              cy={chartY(value)}
                              r="5"
                              tabIndex="0"
                              role="button"
                              aria-label={`${dates[index]}: ${value} tasks remain; ${daily.length} tasks completed`}
                            />
                            <text
                              x={chartX(index)}
                              y={height - pad.bottom + 18}
                              textAnchor="middle"
                              className="chart-date-tick"
                            >
                              {dates[index].slice(5)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                  {hoveredPoint !== null && dates[hoveredPoint] ? (
                    <div className="chart-point-details" role="status">
                      <div>
                        <span>DAILY SNAPSHOT</span>
                        <b>{dates[hoveredPoint]}</b>
                      </div>
                      <div>
                        <small>Remaining tasks</small>
                        <b>
                          {remainingTaskValues[hoveredPoint]} / {sprintTasks.length}
                        </b>
                      </div>
                      <div>
                        <small>Completed that day</small>
                        <b>
                          {completedOn(dates[hoveredPoint]).length} tasks ·{' '}
                          {completedOn(dates[hoveredPoint]).reduce((sum, task) => sum + points(task), 0)}{' '}
                          points
                        </b>
                      </div>
                      <p>
                        {completedOn(dates[hoveredPoint]).length
                          ? completedOn(dates[hoveredPoint])
                              .map((task) => task.title)
                              .join(' · ')
                          : 'No tasks were completed on this day.'}
                      </p>
                    </div>
                  ) : (
                    <p className="chart-point-hint">
                      Focus or hover over a chart point to see its daily breakdown.
                    </p>
                  )}
                  <div className="chart-legend">
                    <span>
                      <i /> Actual tasks remaining
                    </span>
                    <span>
                      <i className="ideal-legend" /> Ideal sprint pace
                    </span>
                    <small>{dates.length} daily data points</small>
                  </div>
                </>
              )}
            </section>
            <div className="chart-content-grid">
              <section className="chart-surface">
                <div className="chart-section-title">
                  <b>Completed points by teammate</b>
                  <span>Story points and task totals in this sprint.</span>
                </div>
                {contributors.length ? (
                  contributors.map((person, index) => (
                    <div className="contributor-chart-row" key={person.id}>
                      <span className={`chart-color chart-color-${index % 5}`} />
                      <Avatar id={person.id} name={person.name} size="mini-avatar" />
                      <span className="contributor-chart-name">{person.name}</span>
                      <span className="contributor-chart-bar">
                        <i
                          className={`chart-bar-${index % 5}`}
                          style={{
                            width: `${completedPoints ? (person.points / completedPoints) * 100 : 0}%`,
                          }}
                        />
                      </span>
                      <b>
                        {person.points} pts · {person.tasks} tasks
                      </b>
                    </div>
                  ))
                ) : (
                  <p className="activity-empty">No completed sprint tasks yet.</p>
                )}
              </section>
              <section className="chart-surface sprint-retrospective-view">
                <div className="chart-section-title">
                  <b>Sprint retrospective · {sprint.name}</b>
                  <span>
                    {sprint.status === 'completed'
                      ? `Reviewed · delivery ${sprint.end}`
                      : `Planned delivery · ${sprint.end}`}
                  </span>
                </div>
                <div className="sprint-review-reading">
                  <article>
                    <b>What went well</b>
                    <p>
                      {sprint.what_went_well ||
                        'Capture the practices and outcomes the team should repeat.'}
                    </p>
                  </article>
                  <article>
                    <b>What went wrong</b>
                    <p>
                      {sprint.what_went_wrong || 'Note blockers or misses to improve the next sprint.'}
                    </p>
                  </article>
                  <article>
                    <b>What are we going to do?</b>
                    <p>{sprint.next_actions || 'Agree on specific follow-up actions and owners.'}</p>
                  </article>
                </div>
                {!readOnly && (
                  <div className="retrospective-review-control">
                    <SprintReviewForm
                      sprint={sprint}
                      project={project}
                      onSaved={saveSprintReview}
                      notify={(message) => {
                        setError(message);
                        setTimeout(() => setError(''), 3500);
                      }}
                    />
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

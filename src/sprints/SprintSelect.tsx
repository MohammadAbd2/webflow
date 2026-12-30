// Offer backlog and sprint placement, with distribution available for batches of tasks.
export function SprintSelect({ sprints, allowDistribution = false }) {
  return (
    <label className="form-label">
      {allowDistribution ? 'Sprint placement' : 'Add to'}
      <select name="sprintId" defaultValue="">
        <option value="">Backlog</option>
        {sprints.map((sprint) => (
          <option key={sprint.id} value={sprint.id}>
            {sprint.name} · {sprint.start_date} – {sprint.end_date}
          </option>
        ))}
        {allowDistribution && sprints.length > 1 && (
          <option value="all">Distribute across sprints</option>
        )}
      </select>
    </label>
  );
}

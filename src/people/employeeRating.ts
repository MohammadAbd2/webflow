// Read the locally saved rating or use the directory value.
export function employeeRating(id, fallback) {
  try {
    return Number(JSON.parse(localStorage.getItem('webflow_ratings') || '{}')[id] || fallback);
  } catch {
    return fallback;
  }
}

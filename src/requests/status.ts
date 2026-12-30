export const requestStatuses = {
  open: 'Open',
  taken: 'Taken',
  approved: 'Approved',
  completed: 'Completed',
};
export const requestOptions = Object.entries(requestStatuses);

// Display the request date in UTC so it stays on the same calendar day.
export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { timeZone: 'UTC' }) : '—';

// Return only unread contract updates for the Contracts navigation badge.
export function getUnreadContractNotifications(notifications) {
  return notifications.filter((item) => item.kind === 'contract' && !item.read);
}

// Clear only the selected contract updates, leaving other notification categories untouched.
export function markContractNotificationsRead(notifications, ids) {
  const readIds = new Set(ids);
  return notifications.map((item) =>
    item.kind === 'contract' && readIds.has(item.id) ? { ...item, read: true } : item,
  );
}
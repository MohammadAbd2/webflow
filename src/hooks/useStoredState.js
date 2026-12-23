import { useEffect, useState } from 'react';

// Restore a browser draft on first render and keep it current as the workspace changes.
export function useStoredState(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  });

  // Persist only the draft that changed.
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}

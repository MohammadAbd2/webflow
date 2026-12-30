import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

// Restore a browser draft on first render and keep it current as the workspace changes.
export function useStoredState<T>(
  key: string,
  fallback: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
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

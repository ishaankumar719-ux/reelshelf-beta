import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Returns a key for the current local day and re-renders the caller when the
 * day changes — at midnight while the app is open, and when the app returns to
 * the foreground on a later day (QA #17: Home showed yesterday's date).
 */
export function useToday(): string {
  const [key, setKey] = useState(dayKey);

  useEffect(() => {
    const refresh = () => setKey((prev) => (prev === dayKey() ? prev : dayKey()));

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    let timer: ReturnType<typeof setTimeout>;
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => { refresh(); scheduleMidnight(); }, next.getTime() - now.getTime());
    };
    scheduleMidnight();

    return () => { sub.remove(); clearTimeout(timer); };
  }, []);

  return key;
}

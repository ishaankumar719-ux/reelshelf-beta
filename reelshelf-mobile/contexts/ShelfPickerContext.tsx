// Opens the "Add to Shelf" sheet from anywhere — used by poster cards (long-press) so a title
// can go on a shelf without opening its page. Title pages keep their own button.
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { ShelfPickerSheet } from '@/components/ShelfPickerSheet';
import { useAuth } from '@/contexts/AuthContext';
import { useMediaPersistence } from '@/hooks/useMediaPersistence';
import type { MediaMeta } from '@/lib/supabase/mediaActions';

type Ctx = { openShelfPicker: (meta: MediaMeta) => void };
const ShelfPickerCtx = createContext<Ctx>({ openShelfPicker: () => {} });

export function useShelfPicker() {
  return useContext(ShelfPickerCtx);
}

/** Route ids a shelf can hold: film-<tmdb>, tv-<tmdb>, book-<id>. */
export function canShelve(routeId: string | undefined | null): routeId is string {
  return !!routeId && (/^(film|tv)-\d+$/.test(routeId) || /^book-.+/.test(routeId));
}

export function ShelfPickerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [meta, setMeta] = useState<MediaMeta | null>(null);
  const openShelfPicker = useCallback(
    (m: MediaMeta) => {
      if (!user) { router.push('/login'); return; }
      setMeta(m);
    },
    [user]
  );
  const value = useMemo(() => ({ openShelfPicker }), [openShelfPicker]);
  return (
    <ShelfPickerCtx.Provider value={value}>
      {children}
      {meta && user ? <ActivePicker key={meta.id} meta={meta} userId={user.id} onClose={() => setMeta(null)} /> : null}
    </ShelfPickerCtx.Provider>
  );
}

function ActivePicker({ meta, userId, onClose }: { meta: MediaMeta; userId: string; onClose: () => void }) {
  // The default shelf (films/shows to watch, reading shelf) uses the same code as the title page.
  const persistence = useMediaPersistence(meta.id, meta, userId);
  return (
    <ShelfPickerSheet
      visible
      onClose={onClose}
      userId={userId}
      meta={meta}
      inDefaultShelf={persistence.inShelf}
      onToggleDefaultShelf={persistence.toggleShelf}
    />
  );
}

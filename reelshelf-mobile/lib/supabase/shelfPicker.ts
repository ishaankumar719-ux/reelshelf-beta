// "Add to Shelf": which of your own shelves a title is on, and putting it on or taking it off.
// Your own shelves are the existing user_lists / user_list_items tables (unchanged); the default
// shelf (films / shows to watch, reading shelf) stays on the existing watchlist code in
// useMediaPersistence. Writes go through the same helpers as the shelf editor.
import { supabase } from './client';
import { addListItem, createList, removeListItem, type ListEditFields, type ListVisibility } from './lists';
import { toDbMediaId, toDbMediaType, type MediaMeta } from './mediaActions';

export interface PickerShelf {
  id: string;
  title: string;
  visibility: ListVisibility;
  isRanked: boolean;
  itemCount: number;
  /** The title's row on this shelf, when it's on it. */
  itemId: string | null;
}

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

/** Older rows store a film or show as "82", newer ones as "tmdb-82"; both mean the same title. */
export function mediaIdVariants(dbId: string): string[] {
  if (dbId.startsWith('tmdb-')) return [dbId, dbId.slice(5)];
  if (/^\d+$/.test(dbId)) return [dbId, `tmdb-${dbId}`];
  return [dbId];
}

export async function loadPickerShelves(userId: string, meta: MediaMeta): Promise<PickerShelf[]> {
  const client = requireClient();
  const { data: lists, error } = await client
    .from('user_lists')
    .select('id, title, visibility, is_ranked')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  const rows = (lists ?? []) as { id: string; title: string; visibility: ListVisibility; is_ranked: boolean }[];
  if (rows.length === 0) return [];

  const ids = rows.map((l) => l.id);
  const [counts, mine] = await Promise.all([
    client.from('user_list_items').select('list_id').in('list_id', ids),
    client
      .from('user_list_items')
      .select('id, list_id')
      .in('list_id', ids)
      .eq('media_type', toDbMediaType(meta.mediaType))
      .in('media_id', mediaIdVariants(toDbMediaId(meta.id))),
  ]);
  if (counts.error) throw counts.error;
  if (mine.error) throw mine.error;
  const countBy = new Map<string, number>();
  for (const r of (counts.data ?? []) as { list_id: string }[]) countBy.set(r.list_id, (countBy.get(r.list_id) ?? 0) + 1);
  const itemBy = new Map<string, string>();
  for (const r of (mine.data ?? []) as { id: string; list_id: string }[]) if (!itemBy.has(r.list_id)) itemBy.set(r.list_id, r.id);

  return rows.map((l) => ({
    id: l.id,
    title: l.title,
    visibility: l.visibility,
    isRanked: l.is_ranked,
    itemCount: countBy.get(l.id) ?? 0,
    itemId: itemBy.get(l.id) ?? null,
  }));
}

export async function putOnShelf(shelfId: string, meta: MediaMeta): Promise<void> {
  await addListItem(shelfId, {
    mediaType: toDbMediaType(meta.mediaType),
    mediaId: toDbMediaId(meta.id),
    title: meta.title,
    posterUrl: meta.posterUrl,
    year: meta.year ? String(meta.year) : null,
    author: meta.mediaType === 'book' ? meta.director : null,
  });
}

/** Takes the title off and closes the gap in the shelf's order (ranks stay 1, 2, 3…). */
export async function takeOffShelf(shelfId: string, itemId: string): Promise<void> {
  const client = requireClient();
  const { data, error } = await client
    .from('user_list_items')
    .select('id')
    .eq('list_id', shelfId)
    .order('rank_order', { ascending: true });
  if (error) throw error;
  const remaining = ((data ?? []) as { id: string }[]).filter((r) => r.id !== itemId);
  await removeListItem(shelfId, itemId, remaining);
}

export async function createShelfWith(userId: string, fields: ListEditFields, meta: MediaMeta): Promise<string> {
  const id = await createList(userId, fields);
  await putOnShelf(id, meta);
  return id;
}

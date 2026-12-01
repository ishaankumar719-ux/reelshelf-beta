// Details for the title that's been pulled off a shelf: the back-cover synopsis and the
// facts shown under it (runtime, seasons, pages). Fetched only for the title on show and
// its neighbours, cached for the session. Nothing is invented: a missing fact is omitted.
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { fetchTmdbDetails, parseMediaRouteId } from '@/lib/tmdb';
import type { ShelfItem } from '@/lib/supabase/shelves';

export interface TitleDetails {
  synopsis: string | null;
  runtime: number | null;      // films, minutes
  seasons: number | null;      // TV
  episodes: number | null;     // TV
  pages: number | null;        // books
  creator: string | null;
}

const cache = new Map<string, Promise<TitleDetails>>();
const EMPTY: TitleDetails = { synopsis: null, runtime: null, seasons: null, episodes: null, pages: null, creator: null };

function stripHtml(s: string) {
  return s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

async function load(item: ShelfItem): Promise<TitleDetails> {
  const parsed = parseMediaRouteId(item.routeId);
  if (parsed) {
    const d = await fetchTmdbDetails(parsed.kind, parsed.tmdbId);
    const eps = d.seasons.reduce((n, s) => n + (s.episodeCount || 0), 0);
    return {
      synopsis: d.synopsis || null,
      runtime: parsed.kind === 'movie' ? d.runtimeMinutes : null,
      seasons: parsed.kind === 'tv' && d.seasons.length ? d.seasons.length : null,
      episodes: parsed.kind === 'tv' && eps ? eps : null,
      pages: null,
      creator: d.creator,
    };
  }
  if (item.mediaType === 'book') {
    // Google Books volume ids are 12 characters of [A-Za-z0-9_-]; other book ids have no lookup.
    const volumeId = item.mediaId.replace(/^book-/, '');
    if (!/^[A-Za-z0-9_-]{12}$/.test(volumeId)) return EMPTY;
    const res = await fetchWithTimeout(`https://www.googleapis.com/books/v1/volumes/${volumeId}`);
    if (!res.ok) return EMPTY;
    const info = (await res.json())?.volumeInfo ?? {};
    return {
      synopsis: typeof info.description === 'string' ? stripHtml(info.description) : null,
      runtime: null, seasons: null, episodes: null,
      pages: typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null,
      creator: Array.isArray(info.authors) ? info.authors[0] : null,
    };
  }
  return EMPTY;
}

export function getTitleDetails(item: ShelfItem): Promise<TitleDetails> {
  let p = cache.get(item.routeId);
  if (!p) {
    const key = item.routeId;
    p = load(item).catch(() => {
      cache.delete(key); // a network blip shouldn't hide the synopsis for the rest of the session
      return EMPTY;
    });
    cache.set(key, p);
  }
  return p;
}

// Author, first-publication year, description and genres for a book page.
// Search results only carry a title and cover into the page, so book pages
// showed nothing else unless the book was one of the built-in seed books.
//
//   book-<Google volume id> → that volume, straight from Google Books
//   anything else (catalogue/Open Library ids, built-ins, or if the volume
//   lookup fails) → the first Google result whose title matches exactly
//
// Best-effort: on any failure the page keeps showing what it already had.
import { fetchVolumes, GBOOKS, openLibraryIsbnCover } from './search';
import { fetchWithTimeout } from './fetchWithTimeout';

export type BookDetail = {
  author:   string | null;
  year:     number | null;
  synopsis: string;
  genres:   string[];
  isbn13:   string | null;
  /** Cover when the page has none: Google's image, else Open Library by ISBN, else by title/author. */
  coverUrl: string | null;
};

const ROUTE_PREFIX = 'book-';
const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Google descriptions are HTML ("<p>…<br>…"). */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function fromVolumeInfo(info: any): BookDetail {
  const authors: string[] = Array.isArray(info?.authors) ? info.authors : [];
  const year = Number(String(info?.publishedDate ?? '').slice(0, 4));
  const ids: { type?: string; identifier?: string }[] = Array.isArray(info?.industryIdentifiers) ? info.industryIdentifiers : [];
  const categories: string[] = Array.isArray(info?.categories) ? info.categories : [];
  return {
    author:   authors.length ? authors.join(', ') : null,
    year:     Number.isFinite(year) && year > 0 ? year : null,
    synopsis: info?.description ? plainText(String(info.description)) : '',
    // "Fiction / Science Fiction / General" → "Science Fiction"
    genres:   [...new Set(categories.map((c) => c.split('/').map((p) => p.trim()).filter((p) => p && p !== 'General').pop() ?? '').filter(Boolean))].slice(0, 3),
    isbn13:   ids.find((i) => i.type === 'ISBN_13')?.identifier ?? null,
    coverUrl: info?.imageLinks?.thumbnail
      ? String(info.imageLinks.thumbnail).replace(/^http:/, 'https:')
      : (() => {
          const isbn = ids.find((i) => i.type === 'ISBN_13')?.identifier ?? ids.find((i) => i.type === 'ISBN_10')?.identifier;
          return isbn ? openLibraryIsbnCover(isbn) : null;
        })(),
  };
}

/** Looks like a Google Books volume id (12 url-safe chars), not an Open Library work or a built-in slug. */
function googleVolumeId(routeId: string): string | null {
  if (!routeId.startsWith(ROUTE_PREFIX)) return null;
  const bare = routeId.slice(ROUTE_PREFIX.length);
  if (bare.startsWith('local-') || /^OL\d+[WM]$/.test(bare)) return null;
  return /^[A-Za-z0-9_-]{10,14}$/.test(bare) ? bare : null;
}

/** Open Library's own search, for a book Google has no picture of at all. */
async function openLibraryCoverByTitle(title: string, author: string | null): Promise<string | null> {
  try {
    const q = `title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author.split(',')[0])}` : ''}&fields=title,cover_i&limit=5`;
    const res = await fetchWithTimeout(`https://openlibrary.org/search.json?${q}`);
    if (!res.ok) return null;
    const docs: { title?: string; cover_i?: number }[] = (await res.json())?.docs ?? [];
    const want = normal(title);
    const doc = docs.find((d) => d.cover_i && normal(d.title ?? '') === want) ?? docs.find((d) => d.cover_i);
    return doc?.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null;
  } catch {
    return null;
  }
}

export async function fetchBookDetail(routeId: string, title: string, needCover = false): Promise<BookDetail | null> {
  const detail = await fetchBookDetailText(routeId, title);
  if (!needCover || detail?.coverUrl) return detail;
  const cover = await openLibraryCoverByTitle(title, detail?.author ?? null);
  if (!cover) return detail;
  return { ...(detail ?? { author: null, year: null, synopsis: '', genres: [], isbn13: null, coverUrl: null }), coverUrl: cover };
}

async function fetchBookDetailText(routeId: string, title: string): Promise<BookDetail | null> {
  const volumeId = googleVolumeId(routeId);
  if (volumeId) {
    try {
      const res = await fetchWithTimeout(`${GBOOKS}/${encodeURIComponent(volumeId)}`);
      if (res.ok) {
        const info = (await res.json())?.volumeInfo;
        if (info?.title) return fromVolumeInfo(info);
      }
    } catch {
      // fall through to a title search
    }
  }
  if (!title.trim()) return null;
  try {
    const data = await fetchVolumes(`intitle:"${title.replace(/"/g, '')}"`);
    const items: any[] = Array.isArray(data?.items) ? data.items : [];
    const want = normal(title);
    const hit = items.find((i) => normal(i?.volumeInfo?.title ?? '') === want && i?.volumeInfo?.description)
      ?? items.find((i) => normal(i?.volumeInfo?.title ?? '') === want);
    return hit ? fromVolumeInfo(hit.volumeInfo) : null;
  } catch {
    return null;
  }
}

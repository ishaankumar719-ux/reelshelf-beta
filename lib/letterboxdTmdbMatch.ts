import type { DiaryMovie } from "./diary"

// Letterboxd exports carry only a title and year. Entries the local catalogue
// didn't recognise (id "letterboxd-<slug>-<year>") are looked up on TMDB here
// so they're saved with a real TMDB id and poster instead of a blank card.
// Same rule as the 22 Dec 2026 backfill: the title (or original title) must
// match once punctuation and a leading "The" are ignored, and the release
// year must be within one year; ties go to the exact year, then popularity.
// Anything that doesn't match keeps its letterboxd id, as before.

const API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY
const POSTER_BASE = "https://image.tmdb.org/t/p/w342"
const CONCURRENCY = 4

type TmdbResult = {
  id: number
  title?: string
  original_title?: string
  release_date?: string
  poster_path?: string | null
  popularity?: number
}

export function normaliseTitle(s: string | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "")
}

export function pickTmdbMatch(title: string, year: number, results: TmdbResult[]): TmdbResult | null {
  const want = normaliseTitle(title)
  const yearOf = (r: TmdbResult) => Number((r.release_date ?? "").slice(0, 4)) || null
  const candidates = results.filter((r) => {
    const y = yearOf(r)
    return (
      y !== null &&
      Math.abs(y - year) <= 1 &&
      (normaliseTitle(r.title) === want || normaliseTitle(r.original_title) === want)
    )
  })
  if (candidates.length === 0) return null
  return candidates.sort(
    (a, b) =>
      Number(yearOf(b) === year) - Number(yearOf(a) === year) || (b.popularity ?? 0) - (a.popularity ?? 0)
  )[0]
}

async function searchTmdb(title: string, year: number, signal?: AbortSignal): Promise<TmdbResult[]> {
  const url =
    `https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}` +
    `&query=${encodeURIComponent(title)}&year=${year}&include_adult=false`
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { signal })
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
      continue
    }
    if (!res.ok) return []
    const data = (await res.json()) as { results?: TmdbResult[] }
    return data.results ?? []
  }
  return []
}

/** Returns the entries with unmatched films linked to TMDB where a confident match exists. */
export async function linkLetterboxdEntriesToTmdb(
  entries: DiaryMovie[],
  signal?: AbortSignal,
  onProgress?: (done: number, total: number) => void
): Promise<DiaryMovie[]> {
  if (!API_KEY) return entries
  const out = [...entries]
  const todo = out
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.mediaType === "movie" && (!e.id || e.id.startsWith("letterboxd-")))
  let done = 0
  let next = 0
  async function worker() {
    while (next < todo.length) {
      if (signal?.aborted) return
      const { e, i } = todo[next++]
      try {
        const match = pickTmdbMatch(e.title, Number(e.year), await searchTmdb(e.title, Number(e.year), signal))
        if (match) {
          out[i] = {
            ...e,
            id: `tmdb-${match.id}`,
            poster: match.poster_path ? `${POSTER_BASE}${match.poster_path}` : e.poster,
          }
        }
      } catch {
        // Network trouble or abort: keep the entry as it was.
      }
      onProgress?.(++done, todo.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker))
  return out
}

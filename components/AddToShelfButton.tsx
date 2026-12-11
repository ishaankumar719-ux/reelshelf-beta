"use client";

// "Add to Shelf" (website), matching the iPhone app: one button that opens a small panel where
// you tick the shelves a title should be on — its default shelf (Films to watch, Shows to watch,
// Reading shelf), then your own shelves, then "New Shelf". Each tick saves straight away.
// Your own shelves are the existing user_lists / user_list_items tables; the default shelf stays
// on whatever watchlist code the page already uses (passed in as `defaultShelf`).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import type { ListMediaType, ListVisibility } from "../lib/supabase/lists";

export type ShelfMedia = {
  mediaType: ListMediaType;
  /** The id as the shelf editor stores it: bare TMDB id for films/TV ("82"), book id for books. */
  mediaId: string;
  title: string;
  posterUrl: string | null;
  year: string | null;
  author?: string | null;
};

type OwnShelf = { id: string; title: string; visibility: ListVisibility; is_ranked: boolean; count: number; itemId: string | null };

const DEFAULT_LABEL: Record<ListMediaType, string> = { movie: "Films to watch", tv: "Shows to watch", book: "Reading shelf" };
const VIS_LABEL: Record<ListVisibility, string> = { public: "Public", unlisted: "Unlisted", private: "Private" };
const FONT = '"Helvetica Now Display","Helvetica Neue",Helvetica,Arial,sans-serif';

/** Older rows store "82", newer ones "tmdb-82"; both are the same title. */
export function mediaIdVariants(id: string): string[] {
  if (id.startsWith("tmdb-")) return [id, id.slice(5)];
  if (/^\d+$/.test(id)) return [id, `tmdb-${id}`];
  return [id];
}

/** Bare id for films/TV ("tmdb-82" → "82"), as the shelf editor writes it. */
export function toShelfMediaId(id: string): string {
  return id.startsWith("tmdb-") && /^\d+$/.test(id.slice(5)) ? id.slice(5) : id;
}

export function ShelfIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 20.5h18" />
      <path d="M5 20.5V6.5h3v14" />
      <path d="M9.5 20.5V4h3v16.5" />
      <path d="m14.5 8.2 2.9-.8 3.3 12.4-2.9.8z" />
    </svg>
  );
}

export default function AddToShelfButton({
  media,
  defaultShelf,
  style,
}: {
  media: ShelfMedia;
  defaultShelf: { on: boolean; toggle: () => void | Promise<void> };
  style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [shelves, setShelves] = useState<OwnShelf[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const sb = createClient();
    if (!sb) return;
    const { data: { session } } = await sb.auth.getSession();
    const uid = session?.user.id ?? null;
    setUserId(uid);
    if (!uid) { setShelves([]); return; }
    const { data: lists, error: e1 } = await sb
      .from("user_lists")
      .select("id, title, visibility, is_ranked")
      .eq("user_id", uid)
      .order("updated_at", { ascending: false });
    if (e1) { setError("Couldn't load your shelves."); setShelves([]); return; }
    const rows = (lists ?? []) as Omit<OwnShelf, "count" | "itemId">[];
    if (rows.length === 0) { setShelves([]); return; }
    const ids = rows.map((r) => r.id);
    const [all, mine] = await Promise.all([
      sb.from("user_list_items").select("list_id").in("list_id", ids),
      sb.from("user_list_items").select("id, list_id").in("list_id", ids).eq("media_type", media.mediaType).in("media_id", mediaIdVariants(media.mediaId)),
    ]);
    const count = new Map<string, number>();
    for (const r of (all.data ?? []) as { list_id: string }[]) count.set(r.list_id, (count.get(r.list_id) ?? 0) + 1);
    const item = new Map<string, string>();
    for (const r of (mine.data ?? []) as { id: string; list_id: string }[]) if (!item.has(r.list_id)) item.set(r.list_id, r.id);
    setShelves(rows.map((r) => ({ ...r, count: count.get(r.id) ?? 0, itemId: item.get(r.id) ?? null })));
  }, [media.mediaType, media.mediaId]);

  // Know up front whether the title is on one of your shelves, so the button can say so.
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  async function toggle(s: OwnShelf) {
    const sb = createClient();
    if (!sb || busy) return;
    setBusy(s.id);
    setError(null);
    try {
      if (s.itemId) {
        const { error: delErr } = await sb.from("user_list_items").delete().eq("id", s.itemId);
        if (delErr) throw delErr;
        // close the gap so ranks stay 1, 2, 3… (same RPC as the shelf editor)
        const { data } = await sb.from("user_list_items").select("id").eq("list_id", s.id).order("rank_order", { ascending: true });
        const payload = ((data ?? []) as { id: string }[]).map((r, i) => ({ id: r.id, rank_order: i + 1 }));
        if (payload.length) await sb.rpc("update_list_items_order", { payload });
      } else {
        const { error: insErr } = await sb.from("user_list_items").insert({
          list_id: s.id,
          media_type: media.mediaType,
          media_id: media.mediaId,
          title: media.title,
          poster_url: media.posterUrl,
          year: media.year,
          rank_order: s.count + 1,
          author: media.author ?? null,
        });
        // 23505: already on this shelf — fine
        if (insErr && (insErr as { code?: string }).code !== "23505") throw insErr;
      }
      await load();
    } catch {
      setError(s.itemId ? `Couldn't take it off “${s.title}”.` : `Couldn't add it to “${s.title}”.`);
    } finally {
      setBusy(null);
    }
  }

  const onCount = (shelves ?? []).filter((s) => s.itemId).length;
  const active = defaultShelf.on || onCount > 0;

  return (
    <div ref={wrap} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        className="rs-btn-press"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          background: active ? "rgba(255,255,255,0.1)" : "transparent",
          color: "white",
          border: active ? "1px solid rgba(255,255,255,0.2)" : "1px solid rgba(255,255,255,0.14)",
          borderRadius: 999,
          padding: "12px 18px",
          fontSize: 14,
          cursor: "pointer",
          fontFamily: FONT,
          ...style,
        }}
      >
        <ShelfIcon />
        {active ? "On your shelf" : "Add to Shelf"}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={`Add ${media.title} to a shelf`}
          style={{
            position: "absolute",
            zIndex: 40,
            top: "calc(100% + 8px)",
            left: 0,
            width: 300,
            maxWidth: "calc(100vw - 32px)",
            background: "#0d0d14",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 14,
            boxShadow: "0 18px 40px rgba(0,0,0,0.55)",
            padding: "12px 14px 10px",
            fontFamily: FONT,
            color: "white",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
            <ShelfIcon size={18} />
            <strong style={{ flex: 1, fontSize: 15 }}>Add to Shelf</strong>
            <button type="button" onClick={() => setOpen(false)} style={{ background: "none", border: 0, color: "#4fd1a5", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: FONT, padding: 4 }}>
              Done
            </button>
          </div>
          <p style={{ margin: "0 0 8px", fontSize: 12.5, color: "rgba(255,255,255,0.62)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{media.title}</p>

          {userId === null && shelves !== null ? (
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", margin: "8px 0" }}>
              <Link href="/auth" style={{ color: "#4fd1a5" }}>Sign in</Link> to put titles on your shelves.
            </p>
          ) : (
            <div style={{ maxHeight: 320, overflowY: "auto" }}>
              <Row title={DEFAULT_LABEL[media.mediaType]} detail="Your shelf" on={defaultShelf.on} onClick={() => void defaultShelf.toggle()} />
              {shelves === null ? (
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: "10px 0" }}>Loading your shelves…</p>
              ) : (
                shelves.map((s) => (
                  <Row
                    key={s.id}
                    title={s.title}
                    detail={`${VIS_LABEL[s.visibility]} · ${s.count} ${s.count === 1 ? "title" : "titles"}${s.is_ranked ? " · Ranked" : ""}`}
                    on={!!s.itemId}
                    busy={busy === s.id}
                    onClick={() => void toggle(s)}
                  />
                ))
              )}
              {shelves && shelves.length === 0 ? (
                <p style={{ fontSize: 12.5, color: "rgba(255,255,255,0.55)", margin: "10px 0 2px" }}>You haven’t made any shelves of your own yet.</p>
              ) : null}
              <Link href="/lists/create" style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, color: "white", textDecoration: "none", fontSize: 14, fontWeight: 600 }}>
                <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>＋</span> New Shelf
              </Link>
            </div>
          )}
          {error ? <p role="alert" style={{ margin: "6px 0 0", fontSize: 12.5, color: "#f3a17a" }}>{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function Row({ title, detail, on, busy, onClick }: { title: string; detail: string; on: boolean; busy?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-busy={busy || undefined}
      onClick={onClick}
      disabled={busy}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        minHeight: 52,
        padding: "6px 0",
        background: "none",
        border: 0,
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        color: "white",
        textAlign: "left",
        cursor: busy ? "progress" : "pointer",
        fontFamily: FONT,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
        <span style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.6)", marginTop: 2 }}>{detail}</span>
      </span>
      <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 999, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", border: on ? "none" : "1.5px solid rgba(255,255,255,0.35)", background: on ? "#1d9e75" : "transparent", fontSize: 13 }}>
        {busy ? "…" : on ? "✓" : ""}
      </span>
    </button>
  );
}

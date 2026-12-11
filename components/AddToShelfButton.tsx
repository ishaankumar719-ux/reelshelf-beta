"use client";

// "Add to Shelf" (website), matching the iPhone app: one button that opens a small panel where
// you tick the shelves a title should be on — its default shelf (Films to watch, Shows to watch,
// Reading shelf), then your own shelves, then "New Shelf". Each tick saves straight away.
// Your own shelves are the existing user_lists / user_list_items tables; the default shelf stays
// on whatever watchlist code the page already uses (passed in as `defaultShelf`).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  variant = "button",
}: {
  media: ShelfMedia;
  defaultShelf: { on: boolean; toggle: () => void | Promise<void> };
  style?: React.CSSProperties;
  /** "icon": a small round shelf button for cards. */
  variant?: "button" | "icon";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newVis, setNewVis] = useState<ListVisibility>("public");
  const [newRanked, setNewRanked] = useState(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [shelves, setShelves] = useState<OwnShelf[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  // On a title page, know up front whether the title is on one of your shelves, so the button can
  // say so. Cards (variant "icon") only look when opened, so a page of 100 cards makes no queries.
  useEffect(() => {
    if (variant !== "button") return;
    queueMicrotask(() => void load());
  }, [load, variant]);

  // The panel sits on the page (not inside the card), so scrolling rows and card links can't clip or swallow it.
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => !!t && (panel.current?.contains(t as Node) || trigger.current?.contains(t as Node));
    const onDoc = (e: MouseEvent) => { if (!inside(e.target)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    const onMove = (e: Event) => { if (!inside(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  function openPanel(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (open) { setOpen(false); return; }
    const r = trigger.current?.getBoundingClientRect();
    if (r) {
      const width = Math.min(300, window.innerWidth - 32);
      const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
      const below = window.innerHeight - r.bottom > 340;
      setPos({ top: below ? r.bottom + 8 : Math.max(16, r.top - 8 - 360), left });
    }
    setCreating(false);
    setOpen(true);
    void load();
  }

  async function createWithTitle(e: React.FormEvent) {
    e.preventDefault();
    const sb = createClient();
    const name = newTitle.trim();
    if (!sb || !userId || !name || busy) return;
    setBusy("new");
    setError(null);
    try {
      const { data: list, error: e1 } = await sb
        .from("user_lists")
        .insert({ user_id: userId, title: name, description: null, visibility: newVis, is_ranked: newRanked })
        .select("id")
        .single();
      if (e1 || !list) throw e1;
      const { error: e2 } = await sb.from("user_list_items").insert({
        list_id: (list as { id: string }).id,
        media_type: media.mediaType,
        media_id: media.mediaId,
        title: media.title,
        poster_url: media.posterUrl,
        year: media.year,
        rank_order: 1,
        author: media.author ?? null,
      });
      if (e2) throw e2;
      setCreating(false);
      setNewTitle("");
      await load();
    } catch {
      setError("Couldn't create the shelf. Please try again.");
    } finally {
      setBusy(null);
    }
  }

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

  const triggerEl =
    variant === "icon" ? (
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? `${media.title}: on your shelf. Change shelves` : `Add ${media.title} to a shelf`}
        title={active ? "On your shelf" : "Add to Shelf"}
        onClick={openPanel}
        className="rs-btn-press"
        style={{
          width: 34,
          height: 34,
          borderRadius: 999,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: active ? "rgba(29,158,117,0.92)" : "rgba(10,10,14,0.72)",
          color: "white",
          border: "1px solid rgba(255,255,255,0.22)",
          backdropFilter: "blur(6px)",
          WebkitBackdropFilter: "blur(6px)",
          cursor: "pointer",
          padding: 0,
          ...style,
        }}
      >
        <ShelfIcon size={17} />
      </button>
    ) : (
      <button
        ref={trigger}
        type="button"
        className="rs-btn-press"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPanel}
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
    );

  const inputStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 8, color: "white", padding: "9px 10px", fontSize: 14, fontFamily: FONT };

  const panelEl =
    open && pos
      ? createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label={`Add ${media.title} to a shelf`}
            // keep clicks here from reaching the card's link
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              zIndex: 1000,
              top: pos.top,
              left: pos.left,
              width: 300,
              maxWidth: "calc(100vw - 32px)",
              background: "#0d0d14",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 14,
              boxShadow: "0 18px 40px rgba(0,0,0,0.55)",
              padding: "12px 14px 10px",
              fontFamily: FONT,
              color: "white",
              textAlign: "left",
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
            ) : creating ? (
              <form onSubmit={(e) => void createWithTitle(e)} style={{ display: "grid", gap: 10, paddingTop: 4 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12, color: "rgba(255,255,255,0.7)" }}>
                  Shelf name
                  <input autoFocus value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={100} placeholder="e.g. All-Time Favourites" style={inputStyle} />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, color: "rgba(255,255,255,0.7)" }}>
                  Who can see it
                  <select value={newVis} onChange={(e) => setNewVis(e.target.value as ListVisibility)} style={inputStyle}>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "rgba(255,255,255,0.85)" }}>
                  <input type="checkbox" checked={newRanked} onChange={(e) => setNewRanked(e.target.checked)} />
                  Ranked (numbered positions)
                </label>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button type="button" onClick={() => setCreating(false)} style={{ background: "none", border: "1px solid rgba(255,255,255,0.16)", color: "white", borderRadius: 999, padding: "8px 14px", fontSize: 13, cursor: "pointer", fontFamily: FONT }}>
                    Cancel
                  </button>
                  <button type="submit" disabled={!newTitle.trim() || busy === "new"} style={{ background: "#1d9e75", border: 0, color: "white", borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: newTitle.trim() ? "pointer" : "not-allowed", opacity: newTitle.trim() ? 1 : 0.5, fontFamily: FONT }}>
                    {busy === "new" ? "Creating…" : "Create and add"}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ maxHeight: 300, overflowY: "auto" }}>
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
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, width: "100%", background: "none", border: 0, color: "white", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: FONT, padding: 0 }}
                >
                  <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>＋</span> New Shelf
                </button>
              </div>
            )}
            {error ? <p role="alert" style={{ margin: "6px 0 0", fontSize: 12.5, color: "#f3a17a" }}>{error}</p> : null}
          </div>,
          document.body
        )
      : null;

  // Cards only: a film or show is shelved by its TMDB id, so a card without one (an old local slug)
  // gets no button rather than a shelf entry the iPhone app can't open.
  if (variant === "icon" && media.mediaType !== "book" && !/^\d+$/.test(media.mediaId)) return null;

  return (
    <>
      {triggerEl}
      {panelEl}
    </>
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

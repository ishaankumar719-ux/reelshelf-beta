// Shelf browsing for iPhone (Shelves Round 6): the Round 5 wooden case with cloth spines,
// covers facing out and the odd book lying flat. Swipe sideways along a shelf, scroll down
// between shelves, tap a title to pull it off and spin it (CoverStage).
// Pinch a shelf to fit more or fewer spines. Rearranging only happens in Arrange mode,
// where every title stands as a plain spine so it can be dragged.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { RS } from '@/constants/theme';
import { posterAt, type Shelf, type ShelfItem, type Visibility } from '@/lib/supabase/shelves';
import { CoverStage } from './CoverStage';
import { BAND, FONT_SPINE, kindOf, shelfSize, useSpineColor } from './shelfLook';
import { PAD_X, firstUnitAfter, layout, rowHeight } from './shelfGeometry';

/* ───────── geometry ───────── */

const EDGE = 48; // drag near a shelf edge to scroll it
const VIRTUAL_FROM = 60; // render only nearby titles on shelves longer than this
const TAP_AFTER_SCROLL_MS = 140; // a touch that stops a moving shelf never opens a title

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const fallbackColor = (seed: string) => `hsl(${hash(seed) % 360}, 26%, 22%)`;

const VIS_LABEL: Record<Visibility, string> = { public: 'Public', unlisted: 'Unlisted', private: 'Private' };
const MEDIA_LABEL: Record<string, string> = { movie: 'FILM', tv: 'SERIES', book: 'BOOK', short_film: 'SHORT' };

function openTitle(item: ShelfItem) {
  router.push(
    `/media/${item.routeId}?title=${encodeURIComponent(item.title)}&posterUrl=${encodeURIComponent(item.poster ?? '')}&mediaType=${item.mediaType}`
  );
}

/* ───────── spine density (pinch or the −/+ buttons), remembered on this device ───────── */

const DENSITIES = [0.85, 1, 1.15, 1.3]; // 1 = the Round 5 prototype's size
const DENSITY_KEY = 'reelshelf.shelves.density.r6';
let densityIndex = 1;
let densityLoaded = false;
const densityListeners = new Set<(i: number) => void>();
function setDensityIndex(i: number) {
  const next = Math.max(0, Math.min(DENSITIES.length - 1, i));
  if (next === densityIndex) return;
  densityIndex = next;
  densityListeners.forEach((l) => l(next));
  AsyncStorage.setItem(DENSITY_KEY, String(next)).catch(() => {});
}
function useDensity(): [number, (i: number) => void] {
  const [i, setI] = useState(densityIndex);
  useEffect(() => {
    densityListeners.add(setI);
    if (!densityLoaded) {
      densityLoaded = true;
      AsyncStorage.getItem(DENSITY_KEY)
        .then((v) => {
          const n = v == null ? NaN : Number(v);
          if (Number.isInteger(n) && n >= 0 && n < DENSITIES.length && n !== densityIndex) {
            densityIndex = n;
            densityListeners.forEach((l) => l(n));
          }
        })
        .catch(() => {});
    }
    return () => {
      densityListeners.delete(setI);
    };
  }, []);
  return [i, setDensityIndex];
}

/* ───────── spine ───────── */

type SpineProps = {
  item: ShelfItem;
  index: number;
  total: number;
  left: number;
  width: number;
  density: number;
  rowH: number;
  hidden: boolean;
  editing: boolean;
  animateLayout: boolean;
  onPress: (index: number) => void;
  onMove: (index: number, delta: number) => void;
  dragging: boolean;
  scrollAdj: SharedValue<number>;
  onDragStart: (index: number) => void;
  onDragMove: (index: number, dx: number, absX: number) => void;
  onDragEnd: (index: number) => void;
};

/** A title's spine on its side: cloth colour from its cover, a FILM / TV band on cases,
 *  the title running top to bottom, the year (or rank) at the foot. */
function SpineFace({ item, width, height, density }: { item: ShelfItem; width: number; height: number; density: number }) {
  const c = useSpineColor(item);
  const kind = kindOf(item.mediaType);
  const band = BAND[kind];
  const bandH = band ? Math.round(12 * density) : 0;
  const footH = Math.round(22 * density);
  const titleH = height - bandH - footH - 6;
  const fs = (item.title.length > 14 ? 8.6 : 9.9) * density;
  const foot = item.rank != null ? String(item.rank) : item.year ?? '';
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      {band ? (
        <View style={{ height: bandH, backgroundColor: 'rgba(0,0,0,0.28)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: Math.max(5.5, 6 * density), fontWeight: '700', letterSpacing: 0.5, color: c.fg }}>{band}</Text>
        </View>
      ) : null}
      {titleH > 0 ? (
        <View style={{ position: 'absolute', top: bandH + 6 + (titleH - width) / 2, left: (width - titleH) / 2, width: titleH, height: width, justifyContent: 'center', transform: [{ rotate: '90deg' }] }}>
          <Text numberOfLines={1} style={{ fontFamily: FONT_SPINE, fontSize: fs, letterSpacing: 0.5, textTransform: 'uppercase', color: c.fg }}>
            {item.title}
          </Text>
        </View>
      ) : null}
      {foot ? (
        <View style={{ position: 'absolute', top: height - 6 - footH / 2 - width / 2, left: (width - footH) / 2, width: footH, height: width, justifyContent: 'center', transform: [{ rotate: '90deg' }] }}>
          <Text numberOfLines={1} style={{ fontSize: Math.max(6.5, 6.3 * density), fontWeight: '700', color: item.rank != null ? RS.colors.gold : c.fg, opacity: item.rank != null ? 1 : 0.8 }}>
            {foot}
          </Text>
        </View>
      ) : null}
      <View style={styles.spineHiLeft} />
      <View style={styles.spineHiRight} />
    </View>
  );
}

const Spine = memo(function Spine({
  item, index, total, left, width, density, rowH, hidden, editing, animateLayout, onPress, onMove, dragging, scrollAdj, onDragStart, onDragMove, onDragEnd,
}: SpineProps) {
  const { h } = shelfSize(item, density);
  const isBook = kindOf(item.mediaType) === 'book';

  // Arrange mode: press and hold a spine, then drag it along the shelf. A quick swipe
  // still scrolls the shelf, and nothing can be dragged outside Arrange mode.
  const tx = useSharedValue(0);
  const lift = useSharedValue(0);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(editing)
        .activateAfterLongPress(220)
        .onStart(() => {
          lift.value = withTiming(1, { duration: 120 });
          runOnJS(onDragStart)(index);
        })
        .onUpdate((e) => {
          tx.value = e.translationX;
          runOnJS(onDragMove)(index, e.translationX, e.absoluteX);
        })
        .onEnd(() => {
          runOnJS(onDragEnd)(index);
        })
        .onFinalize(() => {
          tx.value = 0;
          lift.value = withTiming(0, { duration: 120 });
        }),
    [editing, index, onDragStart, onDragMove, onDragEnd, tx, lift]
  );
  const dragStyle = useAnimatedStyle(() => ({
    zIndex: lift.value > 0 ? 8 : 0,
    transform: [
      { translateX: tx.value + (dragging ? scrollAdj.value : 0) },
      { translateY: -14 * lift.value },
      { scale: 1 + 0.05 * lift.value },
    ],
    shadowOpacity: 0.7 * lift.value,
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        layout={dragging || !animateLayout ? undefined : LinearTransition.duration(220)}
        style={[styles.spine, styles.spineShadow, { left, width, height: h, top: rowH - h, borderRadius: isBook ? 2 : 4, opacity: hidden ? 0 : 1 }, dragStyle]}
      >
        <Pressable
          onPress={() => onPress(index)}
          style={StyleSheet.absoluteFill}
          accessibilityRole={editing ? 'adjustable' : 'button'}
          accessibilityLabel={`${item.title}${item.year ? `, ${item.year}` : ''}`}
          accessibilityHint={editing ? 'Swipe up or down to move. Or hold and drag.' : 'Takes it off the shelf'}
          accessibilityValue={{ text: `${index + 1} of ${total}` }}
          accessibilityActions={editing ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'increment') onMove(index, 1);
            if (e.nativeEvent.actionName === 'decrement') onMove(index, -1);
          }}
        >
          <SpineFace item={item} width={width} height={h} density={density} />
          {editing ? <View style={styles.spineEditing} /> : null}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});

/** A cover facing out (films and TV sit in their case). */
const FaceOut = memo(function FaceOut({ item, index, total, left, width, density, rowH, hidden, onPress }: {
  item: ShelfItem; index: number; total: number; left: number; width: number; density: number; rowH: number; hidden: boolean; onPress: (i: number) => void;
}) {
  const { h, kind } = shelfSize(item, density);
  const isCase = kind !== 'book';
  return (
    <Pressable
      onPress={() => onPress(index)}
      style={[styles.faceOut, { left, width, height: h, top: rowH - h, padding: isCase ? 3 : 0, borderRadius: isCase ? 5 : 2, opacity: hidden ? 0 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.year ? `, ${item.year}` : ''}, cover facing out`}
      accessibilityHint="Takes it off the shelf"
      accessibilityValue={{ text: `${index + 1} of ${total}` }}
    >
      <View style={[StyleSheet.absoluteFill, { margin: isCase ? 3 : 0, borderRadius: 2, overflow: 'hidden' }]}>
        {item.poster ? (
          <Image source={posterAt(item.poster, 'w154')} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={item.key} priority="low" transition={0} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: fallbackColor(item.title) }]} />
        )}
        <LinearGradient colors={['rgba(255,255,255,0.12)', 'rgba(255,255,255,0)']} locations={[0, 0.3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </View>
    </Pressable>
  );
});

/** Two books lying flat, one on the other. */
const Stack = memo(function Stack({ items, indices, total, left, width, density, rowH, hiddenKey, onPress }: {
  items: ShelfItem[]; indices: number[]; total: number; left: number; width: number; density: number; rowH: number; hiddenKey: string | null; onPress: (i: number) => void;
}) {
  let bottom = 0;
  return (
    <>
      {indices.map((i) => {
        const it = items[i];
        const s = shelfSize(it, density);
        const top = rowH - bottom - s.spineW;
        bottom += s.spineW + 1;
        return <FlatSpine key={it.key} item={it} index={i} total={total} left={left} top={top} length={s.h} thick={s.spineW} density={density} hidden={hiddenKey === it.key} onPress={onPress} />;
      })}
    </>
  );
});

function FlatSpine({ item, index, total, left, top, length, thick, density, hidden, onPress }: {
  item: ShelfItem; index: number; total: number; left: number; top: number; length: number; thick: number; density: number; hidden: boolean; onPress: (i: number) => void;
}) {
  const c = useSpineColor(item);
  return (
    <Pressable
      onPress={() => onPress(index)}
      style={[styles.flat, { left, top, width: length, height: thick, backgroundColor: c.bg, opacity: hidden ? 0 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.year ? `, ${item.year}` : ''}, lying flat`}
      accessibilityHint="Takes it off the shelf"
      accessibilityValue={{ text: `${index + 1} of ${total}` }}
    >
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_SPINE, fontSize: 9 * density, letterSpacing: 0.5, textTransform: 'uppercase', color: c.fg }}>
        {item.title}
      </Text>
      {item.year ? <Text style={{ fontSize: Math.max(6.5, 6.3 * density), fontWeight: '700', opacity: 0.8, color: c.fg }}>{item.year}</Text> : null}
    </Pressable>
  );
}

/* ───────── shelf row ───────── */

type RowProps = {
  shelf: Shelf;
  density: number;
  densityIndex: number;
  hiddenKey: string | null;
  editing: boolean;
  canEdit: boolean;
  registerTrack: (id: string, ref: ScrollView | null) => void;
  getScrollX: (id: string) => number;
  onOpen: (shelfId: string, key: string) => void;
  registerReveal: (id: string, fn: ((key: string) => void) | null) => void;
  recentlyScrolled: () => boolean;
  noteScroll: () => void;
  onMove: (shelfId: string, index: number, delta: number) => void;
  onToggleEdit: (id: string) => void;
  onVisibility: (shelf: Shelf) => void;
  onTrackScroll: (id: string, x: number) => void;
  onPinchDensity: (shelfId: string, next: number, focalX: number) => void;
};

function moved<T>(arr: T[], from: number, to: number) {
  if (from === to) return arr;
  const next = [...arr];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

const ShelfRow = memo(function ShelfRow(p: RowProps) {
  const { shelf, density } = p;
  const { width: screenW } = useWindowDimensions();
  // Gestures call through refs so they are never rebuilt in the middle of a drag or pinch.
  const pRef = useRef(p);
  pRef.current = p;
  const rowH = rowHeight(density);
  const baseGeo = useMemo(() => layout(shelf.items, density, p.editing), [shelf.items, density, p.editing]);
  const geoRef = useRef(baseGeo);
  geoRef.current = baseGeo;
  const itemsRef = useRef(shelf.items);
  itemsRef.current = shelf.items;
  const wrapRef = useRef<View>(null);

  // Spines slide when the order changes, but snap when the density changes so the
  // spine under your fingers stays put.
  const [animateLayout, setAnimateLayout] = useState(true);
  const lastDensity = useRef(density);
  useEffect(() => {
    if (lastDensity.current === density) return;
    lastDensity.current = density;
    setAnimateLayout(false);
    const t = setTimeout(() => setAnimateLayout(true), 300);
    return () => clearTimeout(t);
  }, [density]);

  /* ── which spines to render: long shelves only render what's near the screen ── */
  const BUCKET = Math.max(160, Math.round(screenW / 2));
  const [bucket, setBucket] = useState(0);
  const range = useMemo<[number, number]>(() => {
    if (shelf.items.length <= VIRTUAL_FROM) return [0, baseGeo.units.length - 1];
    const x0 = bucket * BUCKET - screenW;
    const x1 = bucket * BUCKET + BUCKET + 2 * screenW;
    return [firstUnitAfter(baseGeo, x0), Math.min(baseGeo.units.length - 1, firstUnitAfter(baseGeo, x1))];
  }, [bucket, BUCKET, screenW, baseGeo, shelf.items.length]);

  /* ── drag to arrange ── */
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number; dx: number; absX: number; startScroll: number } | null>(null);
  const shelfId = shelf.id;
  const wrapBox = useRef({ x: 0, w: screenW });
  const autoTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollAdj = useSharedValue(0);
  const justDragged = useRef(false);
  const order = useMemo(() => (drag ? moved(shelf.items, drag.from, drag.to) : shelf.items), [shelf.items, drag]);
  const geo = useMemo(() => (drag ? layout(order, density, true) : baseGeo), [drag, order, baseGeo, density]);
  const trackRef = useRef<ScrollView | null>(null);

  const retarget = useCallback(() => {
    const st = dragRef.current;
    if (!st) return;
    const adj = pRef.current.getScrollX(shelfId) - st.startScroll;
    const g = geoRef.current;
    const centre = g.lefts[st.from] + g.widths[st.from] / 2 + st.dx + adj;
    const rest = g.lefts.map((l, j) => ({ c: l + g.widths[j] / 2, j })).filter((x) => x.j !== st.from);
    let to = rest.findIndex((x) => x.c > centre);
    if (to === -1) to = rest.length;
    if (to !== st.to) {
      st.to = to;
      Haptics.selectionAsync().catch(() => {});
      setDrag({ from: st.from, to });
    }
  }, [shelfId]);

  const stopAuto = () => {
    if (autoTimer.current) clearInterval(autoTimer.current);
    autoTimer.current = null;
  };
  const onDragStart = useCallback(
    (i: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      justDragged.current = true;
      const startScroll = pRef.current.getScrollX(shelfId);
      dragRef.current = { from: i, to: i, dx: 0, absX: 0, startScroll };
      scrollAdj.value = 0;
      setDrag({ from: i, to: i });
      wrapRef.current?.measureInWindow((x, _y, w) => (wrapBox.current = { x, w }));
      // Hold near an edge to keep scrolling the shelf while dragging.
      stopAuto();
      autoTimer.current = setInterval(() => {
        const st = dragRef.current;
        const track = trackRef.current;
        if (!st || !track || !st.absX) return;
        const { x, w } = wrapBox.current;
        let v = 0;
        if (st.absX < x + EDGE) v = -Math.ceil((x + EDGE - st.absX) / 4);
        else if (st.absX > x + w - EDGE) v = Math.ceil((st.absX - (x + w - EDGE)) / 4);
        if (!v) return;
        const cur = pRef.current.getScrollX(shelfId);
        const max = Math.max(0, geoRef.current.width - w);
        const next = Math.max(0, Math.min(max, cur + v));
        if (next === cur) return;
        track.scrollTo({ x: next, animated: false });
        pRef.current.onTrackScroll(shelfId, next);
        scrollAdj.value = next - st.startScroll;
        retarget();
      }, 16);
    },
    [shelfId, scrollAdj, retarget]
  );
  const onDragMove = useCallback(
    (_i: number, dx: number, absX: number) => {
      const st = dragRef.current;
      if (!st) return;
      st.dx = dx;
      st.absX = absX;
      retarget();
    },
    [retarget]
  );
  const onDragEnd = useCallback(
    (i: number) => {
      stopAuto();
      const to = dragRef.current?.to ?? i;
      dragRef.current = null;
      scrollAdj.value = 0;
      setDrag(null);
      if (to !== i) pRef.current.onMove(shelfId, i, to - i);
      setTimeout(() => (justDragged.current = false), 250);
    },
    [shelfId, scrollAdj]
  );
  useEffect(() => stopAuto, []);

  /* ── tap a title: open it, unless the touch was really stopping or starting a scroll ── */
  const onPress = useCallback(
    (i: number) => {
      if (justDragged.current || pRef.current.recentlyScrolled()) return;
      const key = itemsRef.current[i]?.key;
      if (key) pRef.current.onOpen(shelfId, key);
    },
    [shelfId]
  );

  /* ── before a title goes back: make sure its slot is on screen (only moves if it isn't) ── */
  useEffect(() => {
    const reveal = (k: string) => {
      const idx = itemsRef.current.findIndex((it) => it.key === k);
      const g = geoRef.current;
      const track = trackRef.current;
      if (idx < 0 || !track) return;
      const x = pRef.current.getScrollX(shelfId);
      const viewW = wrapBox.current.w || screenW - 40;
      const l = g.lefts[idx], r = l + g.widths[idx];
      let next = x;
      if (l < x + 16) next = Math.max(0, l - 40);
      else if (r > x + viewW - 24) next = Math.min(Math.max(0, g.width - viewW), r - viewW + 48);
      if (next !== x) {
        track.scrollTo({ x: next, animated: false });
        pRef.current.onTrackScroll(shelfId, next);
      }
    };
    pRef.current.registerReveal(shelfId, reveal);
    return () => pRef.current.registerReveal(shelfId, null);
  }, [shelfId, screenW]);
  const onMove = useCallback((i: number, d: number) => p.onMove(shelf.id, i, d), [p, shelf.id]);

  /* ── pinch to change spine density ── */
  const pinchTo = useCallback((next: number, focalX: number) => pRef.current.onPinchDensity(shelfId, next, focalX), [shelfId]);
  const pinchBase = useSharedValue(p.densityIndex);
  const pinchLevel = useSharedValue(p.densityIndex);
  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .simultaneousWithExternalGesture(nativeScroll)
        .onStart(() => {
          pinchBase.value = pinchLevel.value;
        })
        .onUpdate((e) => {
          // Each ~25% of pinch steps one density level.
          const steps = Math.round(Math.log(e.scale) / Math.log(1.25));
          const next = Math.max(0, Math.min(DENSITIES.length - 1, pinchBase.value + steps));
          if (next !== pinchLevel.value) {
            pinchLevel.value = next;
            runOnJS(pinchTo)(next, e.focalX);
          }
        }),
    [nativeScroll, pinchTo, pinchBase, pinchLevel]
  );
  useEffect(() => {
    pinchLevel.value = p.densityIndex;
  }, [p.densityIndex, pinchLevel]);

  const onScroll = (x: number) => {
    p.noteScroll();
    p.onTrackScroll(shelf.id, x);
    const b = Math.max(0, Math.floor(x / BUCKET));
    if (b !== bucket) setBucket(b);
  };

  return (
    <View style={styles.shelf}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headTitle} numberOfLines={1} accessibilityRole="header">
            {shelf.title}
          </Text>
          <Text style={styles.headSub}>
            {shelf.items.length} {shelf.items.length === 1 ? 'title' : 'titles'}
            {shelf.ranked ? ' · Ranked' : ''}
            {p.canEdit ? ` · ${VIS_LABEL[shelf.visibility]}` : ''}
          </Text>
        </View>
        {p.canEdit ? (
          <View style={styles.headActions}>
            <Chip label={VIS_LABEL[shelf.visibility]} onPress={() => p.onVisibility(shelf)} a11y={`Who can see ${shelf.title}: ${VIS_LABEL[shelf.visibility]}`} />
            {shelf.items.length > 1 ? <Chip label={p.editing ? 'Done' : 'Arrange'} on={p.editing} onPress={() => p.onToggleEdit(shelf.id)} /> : null}
          </View>
        ) : null}
      </View>
      {p.editing ? <Text style={styles.editHint}>Hold a title and drag it, or tap it and use the Move buttons.</Text> : null}
      {shelf.items.length === 0 ? (
        <View>
          <Text style={styles.empty}>Nothing here yet.</Text>
          <LinearGradient pointerEvents="none" colors={['#4a2e1d', '#3a2416', '#24160d']} locations={[0, 0.4, 1]} style={[styles.plank, { position: 'relative', marginTop: 10 }]} />
        </View>
      ) : (
        <GestureDetector gesture={pinch}>
          <View ref={wrapRef} collapsable={false} onLayout={(e) => (wrapBox.current = { x: wrapBox.current.x, w: e.nativeEvent.layout.width })}>
            <GestureDetector gesture={nativeScroll}>
              <ScrollView
                ref={(r) => {
                  trackRef.current = r;
                  p.registerTrack(shelf.id, r);
                }}
                horizontal
                showsHorizontalScrollIndicator={false}
                decelerationRate="normal"
                scrollEventThrottle={32}
                scrollEnabled={!drag}
                onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)}
                contentContainerStyle={{ width: geo.width, height: rowH }}
                accessibilityRole="list"
                accessibilityLabel={shelf.title}
              >
                {p.editing
                  ? shelf.items.map((it, i) => {
                      const isDragged = drag?.from === i;
                      if (!isDragged && (i < range[0] || i > range[1])) return null;
                      return (
                        <Spine
                          key={it.key}
                          item={it}
                          index={i}
                          total={shelf.items.length}
                          left={isDragged ? baseGeo.lefts[i] : geo.lefts[drag ? order.indexOf(it) : i]}
                          width={baseGeo.widths[i]}
                          density={density}
                          rowH={rowH}
                          hidden={p.hiddenKey === it.key}
                          editing
                          animateLayout={animateLayout}
                          onPress={onPress}
                          onMove={onMove}
                          dragging={isDragged}
                          scrollAdj={scrollAdj}
                          onDragStart={onDragStart}
                          onDragMove={onDragMove}
                          onDragEnd={onDragEnd}
                        />
                      );
                    })
                  : baseGeo.units.slice(range[0], range[1] + 1).map((u) => {
                      const i = u.idx[0];
                      const it = shelf.items[i];
                      if (u.kind === 'face') {
                        return <FaceOut key={it.key} item={it} index={i} total={shelf.items.length} left={u.left} width={u.width} density={density} rowH={rowH} hidden={p.hiddenKey === it.key} onPress={onPress} />;
                      }
                      if (u.kind === 'stack') {
                        return <Stack key={it.key} items={shelf.items} indices={u.idx} total={shelf.items.length} left={u.left} width={u.width} density={density} rowH={rowH} hiddenKey={p.hiddenKey} onPress={onPress} />;
                      }
                      return (
                        <Spine
                          key={it.key}
                          item={it}
                          index={i}
                          total={shelf.items.length}
                          left={u.left}
                          width={u.width}
                          density={density}
                          rowH={rowH}
                          hidden={p.hiddenKey === it.key}
                          editing={false}
                          animateLayout={animateLayout}
                          onPress={onPress}
                          onMove={onMove}
                          dragging={false}
                          scrollAdj={scrollAdj}
                          onDragStart={onDragStart}
                          onDragMove={onDragMove}
                          onDragEnd={onDragEnd}
                        />
                      );
                    })}
              </ScrollView>
            </GestureDetector>
            {/* depth at the back of the shelf, and the ends fading into the case */}
            <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.75)', 'rgba(0,0,0,0)']} style={styles.rowShadow} />
            <LinearGradient pointerEvents="none" colors={[CASE_INNER, 'rgba(23,15,11,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.rowFade, { left: 0, width: 12 }]} />
            <LinearGradient pointerEvents="none" colors={['rgba(23,15,11,0)', CASE_INNER]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.rowFade, { right: 0, width: 24 }]} />
            <LinearGradient pointerEvents="none" colors={['#4a2e1d', '#3a2416', '#24160d']} locations={[0, 0.4, 1]} style={styles.plank} />
          </View>
        </GestureDetector>
      )}
    </View>
  );
});

/* ───────── browser ───────── */

type Stage = { shelfId: string; startKey: string; key: string } | null;

export type ShelfBrowserProps = {
  shelves: Shelf[];
  canEdit: boolean;
  header?: React.ReactNode;
  bottomInset?: number;
  onReorder?: (shelf: Shelf, items: ShelfItem[]) => void;
  onVisibility?: (shelf: Shelf, v: Visibility) => void;
};

export function ShelfBrowser({ shelves, canEdit, header, bottomInset = 0, onReorder, onVisibility }: ShelfBrowserProps) {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState<Stage>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [view, setView] = useState<'shelf' | 'grid' | 'list'>('shelf');
  const [dIndex, setDIndex] = useDensity();
  const density = DENSITIES[dIndex];
  const tracks = useRef(new Map<string, ScrollView>());
  const trackX = useRef(new Map<string, number>());

  const registerTrack = useCallback((id: string, ref: ScrollView | null) => {
    if (ref) tracks.current.set(id, ref);
    else tracks.current.delete(id);
  }, []);
  const onTrackScroll = useCallback((id: string, x: number) => trackX.current.set(id, x), []);
  const getScrollX = useCallback((id: string) => trackX.current.get(id) ?? 0, []);

  const onOpen = useCallback((shelfId: string, key: string) => {
    setStage((cur) => cur ?? { shelfId, startKey: key, key });
  }, []);

  // A touch that stops (or starts) any scroll — the wall or a shelf — never opens a title.
  const lastScroll = useRef(0);
  const noteScroll = useCallback(() => { lastScroll.current = Date.now(); }, []);
  const recentlyScrolled = useCallback(() => Date.now() - lastScroll.current < TAP_AFTER_SCROLL_MS, []);
  const reveals = useRef(new Map<string, (key: string) => void>());
  const registerReveal = useCallback((id: string, fn: ((key: string) => void) | null) => {
    if (fn) reveals.current.set(id, fn);
    else reveals.current.delete(id);
  }, []);

  /* density: keep the spine under the pinch where it is; other shelves keep their place proportionally */
  const changeDensity = useCallback(
    (next: number, pinned?: { shelfId: string; focalX: number }) => {
      const from = DENSITIES[dIndex];
      const to = DENSITIES[Math.max(0, Math.min(DENSITIES.length - 1, next))];
      if (from === to) return;
      Haptics.selectionAsync().catch(() => {});
      const ratio = to / from;
      const nextX = new Map<string, number>();
      tracks.current.forEach((_t, id) => {
        const x = trackX.current.get(id) ?? 0;
        const focal = pinned?.shelfId === id ? pinned.focalX : 0;
        nextX.set(id, Math.max(0, PAD_X + (x + focal - PAD_X) * ratio - focal));
      });
      setDIndex(next);
      requestAnimationFrame(() =>
        nextX.forEach((x, id) => {
          tracks.current.get(id)?.scrollTo({ x, animated: false });
          trackX.current.set(id, x);
        })
      );
      AccessibilityInfo.announceForAccessibility(next < dIndex ? 'More titles per shelf' : 'Fewer titles per shelf');
    },
    [dIndex, setDIndex]
  );
  const onPinchDensity = useCallback((shelfId: string, next: number, focalX: number) => changeDensity(next, { shelfId, focalX }), [changeDensity]);

  const move = useCallback(
    (shelfId: string, index: number, delta: number) => {
      const shelf = shelves.find((s) => s.id === shelfId);
      if (!shelf || !onReorder) return;
      const to = index + delta;
      if (to < 0 || to >= shelf.items.length) return;
      const next = [...shelf.items];
      const [it] = next.splice(index, 1);
      next.splice(to, 0, it);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onReorder(shelf, next);
      AccessibilityInfo.announceForAccessibility(`Moved ${it.title} to position ${to + 1}.`);
    },
    [shelves, onReorder]
  );

  const chooseVisibility = useCallback(
    (shelf: Shelf) => {
      const options: Visibility[] = ['public', 'unlisted', 'private'];
      const apply = (v: Visibility) => v !== shelf.visibility && onVisibility?.(shelf, v);
      if (Platform.OS === 'ios') {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: `Who can see “${shelf.title}”?`,
            message: 'Unlisted shelves open by direct link but are left off your profile.',
            options: [...options.map((o) => VIS_LABEL[o]), 'Cancel'],
            cancelButtonIndex: 3,
          },
          (i) => i < 3 && apply(options[i])
        );
      } else {
        Alert.alert(`Who can see “${shelf.title}”?`, undefined, [
          ...options.map((o) => ({ text: VIS_LABEL[o], onPress: () => apply(o) })),
          { text: 'Cancel', style: 'cancel' as const },
        ]);
      }
    },
    [onVisibility]
  );

  const stageShelf = stage ? shelves.find((s) => s.id === stage.shelfId) ?? null : null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottomInset + 40 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={noteScroll}
        onScrollEndDrag={noteScroll}
        onMomentumScrollEnd={noteScroll}
      >
        {header}
        <View style={styles.toolbar}>
          <View style={styles.segment} accessibilityRole="tablist">
            {(['shelf', 'grid', 'list'] as const).map((v) => (
              <Pressable
                key={v}
                onPress={() => setView(v)}
                style={[styles.segBtn, view === v && styles.segOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === v }}
              >
                <Text style={[styles.segLabel, view === v && { color: '#fff' }]}>{v === 'shelf' ? 'Shelf' : v === 'grid' ? 'Grid' : 'List'}</Text>
              </Pressable>
            ))}
          </View>
          {view === 'shelf' ? (
            <View style={styles.density} accessibilityLabel="Spine size">
              <DensityBtn glyph="−" label="Fit more titles on each shelf" disabled={dIndex === 0} onPress={() => changeDensity(dIndex - 1)} />
              <DensityBtn glyph="+" label="Show bigger spines" disabled={dIndex === DENSITIES.length - 1} onPress={() => changeDensity(dIndex + 1)} />
            </View>
          ) : null}
        </View>
        {view === 'shelf' ? (
          <View style={styles.caseOuter}>
            <LinearGradient colors={['#1a110c', '#120c08']} style={styles.caseInner}>
            {shelves.map((shelf) => (
              <ShelfRow
                key={shelf.id}
                shelf={shelf}
                density={density}
                densityIndex={dIndex}
                hiddenKey={stage?.shelfId === shelf.id ? stage.key : null}
                editing={editingId === shelf.id}
                canEdit={canEdit}
                registerTrack={registerTrack}
                getScrollX={getScrollX}
                onTrackScroll={onTrackScroll}
                onOpen={onOpen}
                registerReveal={registerReveal}
                recentlyScrolled={recentlyScrolled}
                noteScroll={noteScroll}
                onMove={move}
                onToggleEdit={(id) => setEditingId((cur) => (cur === id ? null : id))}
                onVisibility={chooseVisibility}
                onPinchDensity={onPinchDensity}
              />
            ))}
            </LinearGradient>
          </View>
        ) : (
          shelves.map((shelf) => <FlatShelf key={shelf.id} shelf={shelf} view={view} />)
        )}
      </ScrollView>

      {stage && stageShelf ? (
        <CoverStage
          key={`${stage.shelfId}:${stage.startKey}`}
          shelf={stageShelf}
          startKey={stage.startKey}
          onWillClose={(k) => reveals.current.get(stageShelf.id)?.(k)}
          reduced={reduced}
          canEdit={canEdit}
          editing={editingId === stage.shelfId}
          onKeyChange={(k) => setStage((cur) => (cur ? { ...cur, key: k } : cur))}
          onMove={(k, d) => {
            const i = stageShelf.items.findIndex((it) => it.key === k);
            if (i >= 0) move(stageShelf.id, i, d);
          }}
          onOpenTitle={(it) => {
            setStage(null);
            openTitle(it);
          }}
          onClosed={() => setStage(null)}
        />
      ) : null}
    </View>
  );
}

function DensityBtn({ glyph, label, disabled, onPress }: { glyph: string; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [styles.densityBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.12)' }, disabled && { opacity: 0.3 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Text style={styles.densityGlyph}>{glyph}</Text>
    </Pressable>
  );
}

function Chip({ label, onPress, disabled, on, a11y }: { label: string; onPress: () => void; disabled?: boolean; on?: boolean; a11y?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.chip, on && styles.chipOn, disabled && { opacity: 0.35 }]}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ disabled: !!disabled, selected: !!on }}
    >
      <Text style={[styles.chipLabel, on && { color: '#141210' }]}>{label}</Text>
    </Pressable>
  );
}

/* ───────── grid & list ───────── */

function FlatShelf({ shelf, view }: { shelf: Shelf; view: 'grid' | 'list' }) {
  return (
    <View style={styles.flatShelf}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headTitle} accessibilityRole="header">{shelf.title}</Text>
          <Text style={styles.headSub}>
            {shelf.items.length} {shelf.items.length === 1 ? 'title' : 'titles'}
          </Text>
        </View>
      </View>
      {view === 'grid' ? (
        <View style={styles.grid}>
          {shelf.items.map((it) => (
            <Pressable key={it.key} style={styles.gridCell} onPress={() => openTitle(it)} accessibilityRole="button" accessibilityLabel={it.title}>
              <View style={styles.gridArt}>
                {it.poster ? (
                  <Image source={posterAt(it.poster, 'w342')} placeholder={posterAt(it.poster, 'w154')} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: fallbackColor(it.title) }]} />
                )}
              </View>
              <Text style={styles.gridTitle} numberOfLines={2}>
                {it.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        shelf.items.map((it, i) => (
          <Pressable key={it.key} style={styles.listRow} onPress={() => openTitle(it)} accessibilityRole="button" accessibilityLabel={it.title}>
            <Text style={styles.listN}>{it.rank ?? i + 1}</Text>
            <View style={styles.listArt}>
              {it.poster ? <Image source={posterAt(it.poster, 'w154')} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle} numberOfLines={2}>{it.title}</Text>
              <Text style={styles.listSub} numberOfLines={1}>
                {[MEDIA_LABEL[it.mediaType], it.year, it.creator].filter(Boolean).join(' · ')}
              </Text>
              {it.note ? <Text style={styles.listNote} numberOfLines={2}>“{it.note}”</Text> : null}
            </View>
          </Pressable>
        ))
      )}
    </View>
  );
}

/* ───────── styles ───────── */

const CASE_INNER = '#170f0b';

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginBottom: 14 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)' },
  segBtn: { minHeight: 34, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center' },
  segOn: { backgroundColor: 'rgba(255,255,255,0.12)' },
  segLabel: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  density: { flexDirection: 'row', gap: 4 },
  densityBtn: { width: 40, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  densityGlyph: { fontSize: 20, lineHeight: 22, color: 'rgba(255,255,255,0.85)' },

  // Round 5: one wooden case holding every shelf
  caseOuter: { marginHorizontal: 12, padding: 8, borderRadius: 6, backgroundColor: '#2a1a11', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.05)', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 20 } },
  caseInner: { borderRadius: 3, overflow: 'hidden' },
  shelf: { paddingTop: 12 },
  head: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingBottom: 6, gap: 10 },
  headTitle: { fontSize: 14, fontWeight: '700', color: RS.colors.textPrimary, letterSpacing: -0.1 },
  headSub: { fontSize: 11.5, color: 'rgba(255,255,255,0.55)', marginTop: 2 },
  rowShadow: { position: 'absolute', left: 0, right: 0, top: 0, height: 18 },
  rowFade: { position: 'absolute', top: 0, bottom: 12 },
  faceOut: { position: 'absolute', backgroundColor: '#0a0a0c', shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: -3, height: 8 } },
  flat: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 2, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.16)', borderBottomWidth: 2, borderBottomColor: 'rgba(0,0,0,0.38)' },
  spineHiLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.16)' },
  spineHiRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(0,0,0,0.38)' },
  headActions: { flexDirection: 'row', gap: 6 },
  editHint: { marginHorizontal: 12, marginBottom: 6, fontSize: 12, color: 'rgba(232,195,122,0.9)' },
  spineShadow: { shadowColor: '#000', shadowRadius: 12, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0 },
  empty: { marginHorizontal: 12, marginTop: 10, fontSize: 13, color: RS.colors.textMuted },

  spine: { position: 'absolute', overflow: 'hidden', backgroundColor: '#26211d' },
  spineEditing: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderColor: 'rgba(232,195,122,0.5)', borderRadius: 3 },
  plank: { height: 12, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },

  chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(255,255,255,0.04)', justifyContent: 'center' },
  chipOn: { backgroundColor: '#e8c37a', borderColor: '#e8c37a' },
  chipLabel: { fontSize: 12.5, fontWeight: '600', color: '#fff' },

  flatShelf: { marginBottom: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, marginTop: 10 },
  gridCell: { width: '33.333%', padding: 4, marginBottom: 6 },
  gridArt: { aspectRatio: 2 / 3, borderRadius: 5, overflow: 'hidden', backgroundColor: '#1b1815' },
  gridTitle: { marginTop: 5, fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: RS.colors.border },
  listN: { width: 22, textAlign: 'right', fontSize: 12, color: RS.colors.textMuted },
  listArt: { width: 40, height: 60, borderRadius: 3, overflow: 'hidden', backgroundColor: '#1b1815' },
  listTitle: { fontSize: 14, fontWeight: '600', color: '#fff' },
  listSub: { fontSize: 12, color: RS.colors.textSecondary, marginTop: 2 },
  listNote: { fontSize: 12.5, color: 'rgba(255,255,255,0.7)', marginTop: 2, fontStyle: 'italic' },
});

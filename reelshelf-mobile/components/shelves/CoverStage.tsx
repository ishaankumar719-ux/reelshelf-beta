// The pulled-out title (Shelves Round 6). Tapping a spine brings the title off the shelf:
// it arrives side-on and turns to its front cover in the middle of the screen, then you can
// drag to spin it (with Round 4's momentum), swipe below it for its neighbours on the same
// shelf, and put it back. The shelf behind never moves, so you return to exactly where you were.
//
// Motion values are Round 4's, unchanged:
//   pull-out   from rotateY(-90°), scale ×0.5, 40pt low → front, tilt −6°, 650 ms, cubic-bezier(.2,.85,.25,1)
//   put back   to the nearest −90°, scale ×0.45, 60pt low, 380 ms, cubic-bezier(.4,0,.6,1)
//   spin       0.55° per point dragged, tilt 0.25° per point (±24°); release velocity capped at 2.2°/ms,
//              slowed ×0.94 per 16 ms, then settles to the nearest front/back in 520 ms
//   flip       +180° in 750 ms
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RatingModal } from '@/components/RatingModal';
import { UniversalReviewComposer } from '@/components/UniversalReviewComposer';
import { useAuth } from '@/contexts/AuthContext';
import { useMediaPersistence } from '@/hooks/useMediaPersistence';
import { getTitleDetails, type TitleDetails } from '@/lib/shelves/titleDetails';
import type { MediaMeta } from '@/lib/supabase/mediaActions';
import { posterAt, type Shelf, type ShelfItem } from '@/lib/supabase/shelves';
import { BAND, FONT_SERIF, FONT_SPINE, TYPE_COLOR, TYPE_LABEL, kindOf, objectSize, useSpineColor, type Kind } from './shelfLook';
import { facingZ, projectedFaceMatrix, type FaceName } from './spinMath';

export type Rect = { x: number; y: number; w: number; h: number };

const EASE_IN = Easing.bezier(0.2, 0.85, 0.25, 1);    // Round 4 pull-out, settle, flip
const EASE_BACK = Easing.bezier(0.4, 0, 0.6, 1);     // Round 4 put back
const EASE_OUT_SWAP = Easing.bezier(0.4, 0, 1, 1);   // Round 6 neighbour swap (leaving)
const PERSPECTIVE = 1100;

type Props = {
  shelf: Shelf;
  startKey: string;
  reduced: boolean;
  canEdit: boolean;
  editing: boolean;
  onKeyChange: (key: string) => void;
  onMove: (key: string, delta: number) => void;
  onOpenTitle: (item: ShelfItem) => void;
  /** Called as the title starts back, so the shelf can make sure its slot is on screen. */
  onWillClose?: (key: string) => void;
  onClosed: () => void;
};

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);

const tick = () => Haptics.selectionAsync().catch(() => {});
const edgeBump = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
  setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {}), 60);
};

export function CoverStage(p: Props) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const items = p.shelf.items;

  // Round 4's stage is 410pt on an 844pt-tall iPhone; scale with the screen.
  const stageH = Math.round(Math.max(300, Math.min(470, H * 0.486)));
  const base = Math.min(1.15, (stageH - 110) / 300, (W * 0.62) / 204);

  const [key, setKey] = useState(p.startKey);
  const index = Math.max(0, items.findIndex((i) => i.key === key));
  const item = items[index];
  const kind = kindOf(item.mediaType);

  /* ── details for the back cover and the facts line ── */
  const [details, setDetails] = useState<TitleDetails | null>(null);
  useEffect(() => {
    let live = true;
    setDetails(null);
    getTitleDetails(item).then((d) => live && setDetails(d));
    // warm the neighbours so a swipe lands on a finished back cover
    items.slice(Math.max(0, index - 2), index + 3).forEach((n) => n.key !== item.key && getTitleDetails(n));
    const urls = items.slice(Math.max(0, index - 2), index + 3).map((n) => posterAt(n.poster, 'w500')).filter(Boolean) as string[];
    Image.prefetch(urls).catch(() => {});
    return () => { live = false; };
  }, [item, index, items]);

  const size = objectSize(kind, details?.pages ?? null, item.key);

  /* ── motion state (UI thread) ── */
  const x = useSharedValue(0);
  const ty = useSharedValue(p.reduced ? 0 : 40);
  const tilt = useSharedValue(0);
  const angle = useSharedValue(p.reduced ? 0 : -90);
  const sc = useSharedValue(p.reduced ? base : 0.5 * base);
  const fade = useSharedValue(p.reduced ? 0 : 1);   // only used for reduced motion
  const veil = useSharedValue(0);
  const ui = useSharedValue(0);
  const railX = useSharedValue(0);
  const browseA0 = useSharedValue(0);
  const vel = useSharedValue(0);
  const coasting = useSharedValue(false);
  const detents = useSharedValue(false);
  const indexSV = useSharedValue(index);
  const countSV = useSharedValue(items.length);
  useEffect(() => { indexSV.value = index; countSV.value = items.length; }, [index, items.length, indexSV, countSV]);

  const closing = useRef(false);
  const pendingDir = useRef(0);
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pull out (Round 4).
  useEffect(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    veil.value = withTiming(1, { duration: 380 });
    AccessibilityInfo.announceForAccessibility(`${item.title}. Drag to turn it. Swipe below it for other titles.`);
    if (p.reduced) {
      fade.value = withTiming(1, { duration: 200 });
      ui.value = withTiming(1, { duration: 200 });
      tilt.value = -6;
      return;
    }
    const t = setTimeout(() => {
      const cfg = { duration: 650, easing: EASE_IN };
      ty.value = withTiming(0, cfg);
      tilt.value = withTiming(-6, cfg);
      angle.value = withTiming(0, cfg);
      sc.value = withTiming(base, cfg);
      ui.value = withTiming(1, { duration: 300 });
    }, 40);
    return () => clearTimeout(t);
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { if (swapTimer.current) clearTimeout(swapTimer.current); }, []);

  const finishClose = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    p.onClosed();
  }, [p]);

  // Put back (Round 4).
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    coasting.value = false;
    detents.value = false;
    p.onWillClose?.(key);
    veil.value = withTiming(0, { duration: 380 });
    ui.value = withTiming(0, { duration: 300 });
    if (p.reduced) {
      fade.value = withTiming(0, { duration: 200 }, (f) => { if (f) runOnJS(finishClose)(); });
      return;
    }
    const cfg = { duration: 380, easing: EASE_BACK };
    const back = Math.round(angle.value / 360) * 360 - 90;
    x.value = withTiming(0, cfg);
    tilt.value = withTiming(0, cfg);
    ty.value = withTiming(60, cfg);
    sc.value = withTiming(0.45 * base, cfg);
    angle.value = withTiming(back, cfg, (f) => { if (f) runOnJS(finishClose)(); });
  }, [key, p, base, angle, x, tilt, ty, sc, veil, ui, fade, coasting, detents, finishClose]);

  /* ── spin (Round 4) ── */
  useFrameCallback((f) => {
    if (!coasting.value) return;
    const dt = Math.min(32, f.timeSincePreviousFrame ?? 16);
    vel.value *= Math.pow(0.94, dt / 16);
    if (Math.abs(vel.value) < 0.04) {
      coasting.value = false;
      detents.value = false;
      const cfg = { duration: 520, easing: EASE_IN };
      angle.value = withTiming(Math.round(angle.value / 180) * 180, cfg);
      tilt.value = withTiming(-6, cfg);
      return;
    }
    angle.value += vel.value * dt;
  });

  // A light tick each quarter turn while you're turning it.
  useAnimatedReaction(
    () => Math.floor((angle.value + 45) / 90),
    (cur, prev) => {
      if (prev !== null && cur !== prev && detents.value) runOnJS(tick)();
    }
  );

  const spin = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(1)
        .onBegin(() => {
          coasting.value = false;
          cancelAnimation(angle);
          cancelAnimation(tilt);
          detents.value = true;
        })
        .onChange((e) => {
          angle.value += e.changeX * 0.55;
          tilt.value = Math.max(-24, Math.min(24, tilt.value - e.changeY * 0.25));
        })
        .onEnd((e) => {
          vel.value = Math.max(-2.2, Math.min(2.2, (0.55 * e.velocityX) / 1000));
          coasting.value = true;
        })
        .onFinalize((_e, success) => {
          if (!success && !coasting.value) {
            detents.value = false;
            const cfg = { duration: 520, easing: EASE_IN };
            angle.value = withTiming(Math.round(angle.value / 180) * 180, cfg);
            tilt.value = withTiming(-6, cfg);
          }
        }),
    [angle, tilt, vel, coasting, detents]
  );

  const flip = useCallback(() => {
    coasting.value = false;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    const cfg = { duration: 750, easing: EASE_IN };
    angle.value = withTiming(Math.round(angle.value / 180) * 180 + 180, cfg);
    tilt.value = withTiming(-6, cfg);
  }, [angle, tilt, coasting]);

  /* ── neighbours on the same shelf (Round 6) ── */
  const goTo = useCallback(
    (j: number, dir: number) => {
      if (closing.current || j === indexSV.value || j < 0 || j >= items.length) return;
      tick();
      coasting.value = false;
      const off = W * 0.72;
      const out = { duration: 160, easing: EASE_OUT_SWAP };
      const turns = Math.round(angle.value / 360) * 360;
      x.value = withTiming(-dir * off, out);
      angle.value = withTiming(turns + dir * 50, out);
      sc.value = withTiming(base * 0.9, out);
      tilt.value = withTiming(0, out);
      ty.value = withTiming(0, out);
      if (swapTimer.current) clearTimeout(swapTimer.current);
      swapTimer.current = setTimeout(() => {
        pendingDir.current = dir;
        const next = items[j];
        setKey(next.key);
        p.onKeyChange(next.key);
        AccessibilityInfo.announceForAccessibility(`${next.title}. ${j + 1} of ${items.length}.`);
      }, 160);
    },
    [items, W, base, p, x, angle, sc, tilt, ty, coasting, indexSV]
  );

  // The new title comes in from the other side once its faces are drawn.
  useEffect(() => {
    const dir = pendingDir.current;
    if (!dir) return;
    pendingDir.current = 0;
    const off = W * 0.72;
    railX.value = 0;
    x.value = dir * off;
    angle.value = -dir * 50;
    sc.value = base * 0.9;
    tilt.value = 0;
    const cfg = { duration: 650, easing: EASE_IN };
    x.value = withTiming(0, cfg);
    angle.value = withTiming(0, cfg);
    sc.value = withTiming(base, cfg);
    tilt.value = withTiming(-6, cfg);
  }, [key, W, base, x, angle, sc, tilt, railX]);

  const RAIL_STEP = 22;
  const browseGesture = useCallback(
    (onRail: boolean) => {
      return Gesture.Pan()
        .activeOffsetX([-10, 10])
        .failOffsetY([-14, 14])
        .onStart(() => {
          coasting.value = false;
          cancelAnimation(angle);
          browseA0.value = Math.round(angle.value / 180) * 180;
        })
        .onUpdate((e) => {
          const dx = e.translationX;
          const i = indexSV.value;
          const atEdge = (dx > 0 && i <= 0) || (dx < 0 && i >= countSV.value - 1);
          const pull = atEdge ? dx * 0.18 : dx * 0.55;
          x.value = pull;
          angle.value = browseA0.value - pull * 0.15;
          railX.value = atEdge ? dx * 0.25 : dx;
        })
        .onEnd((e) => {
          const dx = e.translationX;
          let n = 0;
          if (onRail) n = -Math.round(dx / RAIL_STEP);
          else if (Math.abs(dx) > 70 || Math.abs(e.velocityX) > 450) n = dx < 0 ? 1 : -1;
          if (onRail && n === 0 && Math.abs(e.velocityX) > 450) n = e.velocityX < 0 ? 1 : -1;
          const i = indexSV.value;
          const j = Math.max(0, Math.min(countSV.value - 1, i + n));
          if (j === i) {
            if (n !== 0) runOnJS(edgeBump)();
            const back = { duration: 320, easing: EASE_IN };
            x.value = withTiming(0, back);
            angle.value = withTiming(browseA0.value, back);
            railX.value = withTiming(0, { duration: 260, easing: EASE_IN });
            return;
          }
          runOnJS(goTo)(j, j > i ? 1 : -1);
        });
    },
    [angle, x, railX, indexSV, countSV, coasting, goTo, browseA0]
  );
  const browseBelow = useMemo(() => browseGesture(false), [browseGesture]);
  // The rail steps by distance; it wins over the wider swipe area it sits in.
  const browseRail = useMemo(() => browseGesture(true).blocksExternalGesture(browseBelow), [browseGesture, browseBelow]);

  /* ── styles driven by motion ── */
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const blurProps = useAnimatedProps(() => ({ intensity: 36 * veil.value }));
  const uiStyle = useAnimatedStyle(() => ({ opacity: ui.value }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const railStyle = useAnimatedStyle(() => ({ transform: [{ translateX: railX.value }] }));

  /* ── persisted actions: the same diary/watchlist code the title page uses ── */
  const supported = item.mediaType !== 'short_film';
  const meta: MediaMeta | null = supported
    ? {
        id: item.routeId,
        title: item.title,
        posterUrl: item.poster,
        mediaType: kind,
        year: Number(item.year) || 0,
        genres: [],
        runtime: details?.runtime ?? null,
        voteAverage: null,
        director: item.creator,
      }
    : null;
  const persistence = useMediaPersistence(item.routeId, meta, user?.id ?? null);
  const [rateOpen, setRateOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const press = (fn: () => void) => () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); fn(); };

  const facts = [details?.creator && kind === 'tv' ? details.creator : item.creator, item.year];
  if (kind === 'film' && details?.runtime) facts.push(`${details.runtime} min`);
  if (kind === 'tv' && details?.seasons) facts.push(`${details.seasons} ${details.seasons === 1 ? 'season' : 'seasons'}${details.episodes ? ` · ${details.episodes} episodes` : ''}`);
  if (kind === 'book' && details?.pages) facts.push(`${details.pages} pages`);
  const factLine = facts.filter(Boolean).join(' · ');

  const neighbours = useMemo(() => {
    const from = Math.max(0, index - 8);
    return items.slice(from, Math.min(items.length, index + 9)).map((it, n) => ({ it, j: from + n }));
  }, [items, index]);
  const railLefts = useMemo(() => {
    let l = 0;
    return neighbours.map(({ it }) => {
      const w = railW(it);
      const left = l;
      l += w + 4;
      return { left, w };
    });
  }, [neighbours]);
  const cur = neighbours.findIndex((n) => n.j === index);
  const railOffset = cur >= 0 ? W / 2 - (railLefts[cur].left + railLefts[cur].w / 2) : 0;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close} supportedOrientations={['portrait']}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AnimatedBlur tint="dark" animatedProps={blurProps} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} pointerEvents="none" />

        <View style={{ flex: 1 }} accessibilityViewIsModal onAccessibilityEscape={close}>
          {/* top bar */}
          <Animated.View style={[styles.top, { paddingTop: insets.top + 6 }, uiStyle]}>
            <Pressable onPress={close} style={({ pressed }) => [styles.backPill, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Back to shelf" hitSlop={6}>
              <Text style={styles.backGlyph}>‹</Text>
              <Text style={styles.backLabel}>Back to shelf</Text>
            </Pressable>
            <Text style={[styles.typeLabel, { color: TYPE_COLOR[kind] }]}>{TYPE_LABEL[kind]}</Text>
          </Animated.View>

          {/* the title: drag anywhere here to spin it */}
          <GestureDetector gesture={spin}>
            <Animated.View
              style={[{ height: stageH }, fadeStyle]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`${item.title}, ${TYPE_LABEL[kind]}`}
              accessibilityHint="Swipe up or down for the next or previous title on this shelf."
              accessibilityValue={{ text: `${index + 1} of ${items.length}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate', label: 'Flip' }]}
              onAccessibilityAction={(e) => {
                const n = e.nativeEvent.actionName;
                if (n === 'increment') goTo(index + 1, 1);
                else if (n === 'decrement') goTo(index - 1, -1);
                else flip();
              }}
            >
              <Box3D item={item} kind={kind} size={size} stageW={W} stageH={stageH} details={details} x={x} ty={ty} tilt={tilt} angle={angle} sc={sc} />
            </Animated.View>
          </GestureDetector>
          <Animated.View style={[styles.floorShadow, { width: 200 * base, left: (W - 200 * base) / 2 }, uiStyle]} pointerEvents="none" />

          {/* below the title: swipe sideways for neighbours */}
          <GestureDetector gesture={browseBelow}>
            <Animated.View style={[{ flex: 1 }, uiStyle]}>
              <View style={styles.info}>
                <Pressable onPress={() => p.onOpenTitle(item)} accessibilityRole="link" accessibilityLabel={`Open ${item.title}`} hitSlop={6}>
                  <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                </Pressable>
                {factLine ? <Text style={styles.facts} numberOfLines={1}>{factLine}</Text> : null}
                {item.note ? <Text style={styles.note} numberOfLines={2}>“{item.note}”</Text> : null}
                <Text style={styles.hint}>Drag to spin · swipe below for neighbours</Text>
              </View>

              <GestureDetector gesture={browseRail}>
                <View style={styles.railBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Animated.View style={[styles.railRow, { transform: [{ translateX: railOffset }] }]}>
                    <Animated.View style={[StyleSheet.absoluteFill, railStyle]}>
                      {neighbours.map(({ it, j }, n) => (
                        <RailSpine key={it.key} item={it} left={railLefts[n].left} w={railLefts[n].w} current={j === index} onPress={() => goTo(j, j > index ? 1 : -1)} />
                      ))}
                    </Animated.View>
                  </Animated.View>
                  <View style={styles.railPlank} />
                </View>
              </GestureDetector>

              <View style={[styles.actions, { paddingBottom: insets.bottom + 18 }]}>
                {supported && user ? (
                  <>
                    <Action label={persistence.watched ? (kind === 'book' ? 'Read' : 'Watched') : kind === 'book' ? 'Mark as read' : 'Mark as watched'} on={persistence.watched} onPress={press(persistence.toggleWatched)} />
                    {kind === 'tv' ? <Action label="Seasons" onPress={press(() => p.onOpenTitle(item))} /> : null}
                    <Action label={persistence.rating > 0 ? `Rated ${persistence.rating.toFixed(1)}` : 'Rate'} on={persistence.rating > 0} onPress={press(() => setRateOpen(true))} />
                    <Action label={persistence.review ? 'Reviewed' : 'Review'} on={!!persistence.review} onPress={press(() => setReviewOpen(true))} />
                  </>
                ) : null}
                <Action label="Flip" onPress={flip} />
                {p.canEdit && p.editing ? (
                  <>
                    <Action label="← Move" disabled={index === 0} onPress={() => p.onMove(key, -1)} a11y="Move left on the shelf" />
                    <Action label="Move →" disabled={index === items.length - 1} onPress={() => p.onMove(key, 1)} a11y="Move right on the shelf" />
                  </>
                ) : null}
                {persistence.error ? <Text style={styles.error}>{persistence.error}</Text> : null}
              </View>
            </Animated.View>
          </GestureDetector>
        </View>

        {supported && user ? (
          <>
            <RatingModal
              visible={rateOpen}
              title={item.title}
              initialValue={persistence.rating}
              onCancel={() => setRateOpen(false)}
              onSave={(v) => { persistence.saveRating(v); setRateOpen(false); }}
            />
            <UniversalReviewComposer
              visible={reviewOpen}
              onClose={() => setReviewOpen(false)}
              onSaved={(entry) => persistence.applyComposerSave({ rating: entry.rating, review: entry.review, containsSpoilers: entry.containsSpoilers })}
              mediaId={item.routeId}
              mediaType={kind}
              title={item.title}
              posterUrl={item.poster}
              year={Number(item.year) || 0}
              director={item.creator}
              runtime={details?.runtime ?? null}
            />
          </>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

/* ───────── the box: six faces, each with its own 3D matrix ───────── */

type BoxProps = {
  item: ShelfItem; kind: Kind; size: { w: number; h: number; d: number }; stageW: number; stageH: number; details: TitleDetails | null;
  x: SharedValue<number>; ty: SharedValue<number>; tilt: SharedValue<number>; angle: SharedValue<number>; sc: SharedValue<number>;
};

function Box3D({ item, kind, size, stageW, stageH, details, x, ty, tilt, angle, sc }: BoxProps) {
  const color = useSpineColor(item);
  const isCase = kind !== 'book';
  const { w, h, d } = size;
  const common = { w, h, d, stageW, stageH, x, ty, tilt, angle, sc };
  const facts = [TYPE_LABEL[kind], item.creator, item.year];
  if (kind === 'film' && details?.runtime) facts.push(`${details.runtime} min`);
  if (kind === 'tv' && details?.seasons) facts.push(`${details.seasons} ${details.seasons === 1 ? 'season' : 'seasons'}`);
  if (kind === 'book' && details?.pages) facts.push(`${details.pages} pages`);
  const synopsis = details == null ? '' : details.synopsis ?? 'No synopsis available.';
  const pages = !isCase;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Face face="front" {...common}>
        <View style={[StyleSheet.absoluteFill, isCase ? styles.caseShell : styles.bookFront]}>
          <View style={[styles.flex, isCase ? styles.caseInner : styles.bookFront]}>
            {item.poster ? (
              <Image source={posterAt(item.poster, 'w500')} placeholder={posterAt(item.poster, 'w154')} placeholderContentFit="cover" style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={item.key} transition={120} />
            ) : (
              <LinearGradient colors={[color.bg, '#0d0d14']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={[StyleSheet.absoluteFill, styles.noCover]}>
                <Text style={[styles.noCoverTitle, { color: color.fg }]}>{item.title}</Text>
                <Text style={styles.noCoverChip}>No verified cover yet</Text>
              </LinearGradient>
            )}
          </View>
          <LinearGradient colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.06)']} locations={[0, 0.28, 0.72, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.45 }} style={StyleSheet.absoluteFill} />
        </View>
      </Face>

      <Face face="back" {...common}>
        <View style={[StyleSheet.absoluteFill, isCase ? styles.caseShell : styles.bookBack]}>
          <LinearGradient colors={[color.bg, '#0b0b10']} locations={[0, 0.62]} style={[styles.flex, isCase ? styles.caseInner : styles.bookBack, styles.backInner]}>
            <Text style={[styles.backTitle, { color: color.fg }]} numberOfLines={3}>{item.title}</Text>
            <Text style={styles.backBlurb} numberOfLines={isCase ? 10 : 11}>{synopsis}</Text>
            <View style={styles.flex} />
            <Text style={styles.backMeta} numberOfLines={2}>{facts.filter(Boolean).join(' · ')}</Text>
            <View style={styles.backFoot}>
              <Text style={styles.backBrand}>REELSHELF</Text>
              <Text style={styles.backNote}>Back generated from catalogue details</Text>
            </View>
          </LinearGradient>
        </View>
      </Face>

      <Face face="spine" {...common}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color.bg }]}>
          {BAND[kind] ? (
            <View style={styles.spineBand}><Text style={[styles.spineBandText, { color: color.fg }]}>{BAND[kind]}</Text></View>
          ) : null}
          <VerticalText text={item.title} boxW={d} boxH={h - (BAND[kind] ? 26 : 0) - 70} top={(BAND[kind] ? 26 : 0) + 10} size={item.title.length > 14 ? 15 : 19} color={color.fg} font={FONT_SPINE} upper />
          <VerticalText text={item.creator ?? ''} boxW={d} boxH={56} top={h - 62} size={9} color={color.fg} />
          <View style={styles.spineHiLeft} />
          <View style={styles.spineHiRight} />
        </View>
      </Face>

      <Face face="edge" {...common}>
        {pages ? <PageEdge horizontal /> : <LinearGradient colors={['#0d0d12', '#1c1c24', '#0d0d12']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 3 }]} />}
      </Face>
      <Face face="top" {...common}>
        {pages ? <PageEdge /> : <LinearGradient colors={['#0d0d12', '#1c1c24', '#0d0d12']} style={StyleSheet.absoluteFill} />}
      </Face>
      <Face face="bottom" {...common}>
        {pages ? <PageEdge /> : <LinearGradient colors={['#0d0d12', '#1c1c24', '#0d0d12']} style={StyleSheet.absoluteFill} />}
      </Face>
    </View>
  );
}

type FaceProps = {
  face: FaceName; w: number; h: number; d: number; stageW: number; stageH: number;
  x: SharedValue<number>; ty: SharedValue<number>; tilt: SharedValue<number>; angle: SharedValue<number>; sc: SharedValue<number>;
  children: React.ReactNode;
};

function Face({ face, w, h, d, stageW, stageH, x, ty, tilt, angle, sc, children }: FaceProps) {
  const fw = face === 'spine' || face === 'edge' ? d : w;
  const fh = face === 'top' || face === 'bottom' ? d : h;
  const style = useAnimatedStyle(() => {
    const m = projectedFaceMatrix(face, w, h, d, x.value, ty.value, tilt.value, angle.value, sc.value, PERSPECTIVE);
    return {
      // Faces turned away are hidden twice over: by the layer itself and here, so an edge-on
      // face can never draw over the one in front of it.
      opacity: facingZ(face, tilt.value, angle.value) > 0.001 ? 1 : 0,
      // a lone matrix: React Native ignores `matrix` when anything else is in the list
      transform: [{ matrix: m }],
    };
  });
  return (
    <Animated.View style={[styles.face, { width: fw, height: fh, left: (stageW - fw) / 2, top: (stageH - fh) / 2 }, style]}>
      {children}
    </Animated.View>
  );
}

function VerticalText({ text, boxW, boxH, top, size, color, font, upper }: { text: string; boxW: number; boxH: number; top: number; size: number; color: string; font?: string; upper?: boolean }) {
  if (!text || boxH <= 0) return null;
  // A box as tall as the space, laid on its side so the text reads top to bottom.
  return (
    <View style={{ position: 'absolute', top: top + (boxH - boxW) / 2, left: (boxW - boxH) / 2, width: boxH, height: boxW, justifyContent: 'center', transform: [{ rotate: '90deg' }] }}>
      <Text numberOfLines={1} style={{ color, fontSize: size, fontFamily: font, fontWeight: font ? undefined : '600', letterSpacing: upper ? 0.9 : 0, textTransform: upper ? 'uppercase' : 'none', opacity: upper ? 1 : 0.85 }}>
        {text}
      </Text>
    </View>
  );
}

const PAGE_STOPS = (() => {
  const colors: string[] = [];
  const locations: number[] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? '#d9cdb3' : '#efe6d2';
    colors.push(c, c);
    locations.push(i / n, (i + 1) / n);
  }
  return { colors, locations };
})();

function PageEdge({ horizontal }: { horizontal?: boolean }) {
  return (
    <LinearGradient
      colors={PAGE_STOPS.colors as unknown as readonly [string, string, ...string[]]}
      locations={PAGE_STOPS.locations as unknown as readonly [number, number, ...number[]]}
      start={{ x: 0, y: 0 }}
      end={horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
}

/* ───────── the neighbour rail: a small piece of the real shelf ───────── */

function railW(it: ShelfItem) {
  const o = objectSize(kindOf(it.mediaType), null, it.key);
  return Math.round(Math.max(12, Math.min(20, o.d * 0.42)));
}

const RailSpine = memo(function RailSpine({ item, left, w, current, onPress }: { item: ShelfItem; left: number; w: number; current: boolean; onPress: () => void }) {
  const c = useSpineColor(item);
  const h = kindOf(item.mediaType) === 'book' ? 46 : 42;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      style={[
        styles.railSpine,
        { left, width: w, height: h, backgroundColor: c.bg, transform: [{ translateY: current ? -8 : 0 }] },
        current && styles.railCurrent,
      ]}
    />
  );
});

function Action({ label, onPress, on, disabled, a11y }: { label: string; onPress: () => void; on?: boolean; disabled?: boolean; a11y?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.action, on && styles.actionOn, pressed && { opacity: 0.8 }, disabled && { opacity: 0.35 }]}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
    >
      <Text style={[styles.actionLabel, on && { color: '#4fd1a5' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  veil: { backgroundColor: 'rgba(7,7,11,0.64)' },
  top: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backPill: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingLeft: 10, paddingRight: 14, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(13,13,20,0.7)' },
  backGlyph: { fontSize: 24, lineHeight: 26, color: 'rgba(255,255,255,0.92)', marginTop: -2 },
  backLabel: { fontSize: 13.5, fontWeight: '600', color: 'rgba(255,255,255,0.92)' },
  typeLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.7, textTransform: 'uppercase' },

  face: { position: 'absolute', backfaceVisibility: 'hidden' },
  caseShell: { backgroundColor: '#121218', borderRadius: 8, padding: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  caseInner: { borderRadius: 3, overflow: 'hidden', backgroundColor: '#1b1815' },
  bookFront: { borderTopLeftRadius: 2, borderBottomLeftRadius: 2, borderTopRightRadius: 5, borderBottomRightRadius: 5, overflow: 'hidden', backgroundColor: '#1b1815' },
  bookBack: { borderTopLeftRadius: 5, borderBottomLeftRadius: 5, borderTopRightRadius: 2, borderBottomRightRadius: 2, overflow: 'hidden' },
  noCover: { padding: 18, justifyContent: 'space-between' },
  noCoverTitle: { fontFamily: FONT_SERIF, fontSize: 22, lineHeight: 26 },
  noCoverChip: { alignSelf: 'flex-start', overflow: 'hidden', fontSize: 10.5, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.5)', color: 'rgba(255,255,255,0.92)' },
  backInner: { paddingHorizontal: 16, paddingVertical: 18, gap: 10 },
  backTitle: { fontFamily: FONT_SERIF, fontSize: 15, lineHeight: 19 },
  backBlurb: { fontSize: 11.5, lineHeight: 17, color: 'rgba(255,255,255,0.88)' },
  backMeta: { fontSize: 10, lineHeight: 15, color: 'rgba(255,255,255,0.66)' },
  backFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.2)', paddingTop: 8 },
  backBrand: { fontSize: 9, fontWeight: '700', letterSpacing: 1.1, color: 'rgba(255,255,255,0.66)' },
  backNote: { flexShrink: 1, fontSize: 9, color: 'rgba(255,255,255,0.66)', textAlign: 'right' },
  spineBand: { height: 26, backgroundColor: 'rgba(0,0,0,0.28)', alignItems: 'center', justifyContent: 'center' },
  spineBandText: { fontSize: 8, fontWeight: '700', letterSpacing: 0.7 },
  spineHiLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(255,255,255,0.14)' },
  spineHiRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 3, backgroundColor: 'rgba(0,0,0,0.35)' },

  floorShadow: { position: 'absolute', height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)', opacity: 0.6 },
  info: { paddingHorizontal: 20, paddingTop: 2, alignItems: 'center' },
  title: { fontFamily: FONT_SERIF, fontSize: 21, lineHeight: 26, color: '#fff', textAlign: 'center' },
  facts: { marginTop: 6, fontSize: 13, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  note: { marginTop: 6, fontSize: 13, color: 'rgba(255,255,255,0.75)', fontStyle: 'italic', textAlign: 'center' },
  hint: { marginTop: 7, fontSize: 11.5, color: 'rgba(255,255,255,0.62)', textAlign: 'center' },

  railBox: { height: 66, marginTop: 12, overflow: 'hidden' },
  railRow: { position: 'absolute', left: 0, top: 0, bottom: 6, width: 2000 },
  railSpine: { position: 'absolute', bottom: 0, borderRadius: 2 },
  railCurrent: { borderWidth: 1.5, borderColor: '#4fd1a5' },
  railPlank: { position: 'absolute', left: '18%', right: '18%', bottom: 0, height: 5, borderRadius: 2, backgroundColor: '#3a2416' },

  actions: { marginTop: 'auto', paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  action: { minHeight: 44, paddingHorizontal: 15, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(13,13,20,0.75)', justifyContent: 'center' },
  actionOn: { borderColor: '#1d9e75', backgroundColor: 'rgba(29,158,117,0.18)' },
  actionLabel: { fontSize: 13.5, fontWeight: '600', color: 'rgba(255,255,255,0.92)' },
  error: { width: '100%', textAlign: 'center', fontSize: 12, color: '#f87171', marginTop: 4 },
});

import { useCallback, useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { RatingModal } from '@/components/RatingModal';
import { ShelfPickerSheet } from '@/components/ShelfPickerSheet';
import { UniversalReviewComposer } from '@/components/UniversalReviewComposer';
import { RS } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import type { DiaryEntryFull } from '@/lib/supabase/diaryComposer';
import type { MediaType } from '@/data/seedHomeContent';
import { BETA_LINE } from '@/lib/webUrl';
import { canonicalBookId } from '@/lib/messaging/api';
import { parseMediaRouteId } from '@/lib/tmdb';
import { loadPickerShelves } from '@/lib/supabase/shelfPicker';
import type { MediaMeta } from '@/lib/supabase/mediaActions';

interface MediaPrimaryActionsProps {
  id:              string;
  title:           string;
  synopsis?:       string;
  mediaType:       MediaType;
  posterUrl:       string | null;
  year:            number;
  genres?:         string[];
  runtime?:        number | null;
  voteAverage?:    number | null;
  director?:       string | null;
  inShelf:         boolean;
  watched:         boolean;
  rating:          number;
  review:          string;
  error?:          string | null;
  onToggleShelf:   () => void;
  onToggleWatched: () => void;
  onSaveRating:    (value: number) => void;
  /** Called after the composer saves directly to Supabase, so the screen's persisted state reflects it without a redundant re-fetch. */
  onReviewSaved:   (entry: DiaryEntryFull) => void;
}

// Text-only on purpose: the website splits titles across /movies, /tv and
// /books with their own id formats, so there is no single web page to link
// to from a mobile media id yet. Add a link here once that mapping exists.
function buildMediaShareMessage(title: string, year: number, synopsis: string | undefined): string {
  return [
    `${title}${year ? ` (${year})` : ''}, on ReelShelf`,
    synopsis,
    BETA_LINE,
  ].filter(Boolean).join('\n\n');
}

// Discover Phase 3 established the pattern this reuses: glass-surface pill,
// `RS.button.primaryFill/primaryBorder/primaryText` for the "on" state
// (same tokens as Discover's FilterChips active chip) — no new visual system.
//
// Add to Shelf / Watched / Rate / Review now persist via AsyncStorage (see
// hooks/useMediaPersistence.ts) — device-local, not tied to any account.
export function MediaPrimaryActions({
  id,
  title,
  synopsis,
  mediaType,
  posterUrl,
  year,
  genres,
  runtime,
  voteAverage,
  director,
  inShelf,
  watched,
  rating,
  review,
  error,
  onToggleShelf,
  onToggleWatched,
  onSaveRating,
  onReviewSaved,
}: MediaPrimaryActionsProps) {
  const { user } = useAuth();
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [reviewComposerOpen, setReviewComposerOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [onOwnShelves, setOnOwnShelves] = useState(0);

  const meta: MediaMeta = {
    id, title, posterUrl, mediaType, year,
    genres: genres ?? [], runtime: runtime ?? null, voteAverage: voteAverage ?? null, director: director ?? null,
  };
  // Whether the title is already on one of your own shelves, so the button can say so.
  useEffect(() => {
    if (!user) { setOnOwnShelves(0); return; }
    let live = true;
    loadPickerShelves(user.id, meta)
      .then((s) => { if (live) setOnOwnShelves(s.filter((x) => x.itemId).length); })
      .catch(() => {});
    return () => { live = false; };
    // re-check only when the title or account changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, id]);
  const onCountChange = useCallback((n: number) => setOnOwnShelves(n), []);

  const haptic = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

  // Personal actions require a real account now that they're Supabase-backed
  // — logged-out taps route to Sign In rather than silently going nowhere.
  const requireAuth = (): boolean => {
    if (user) return true;
    haptic();
    router.push('/login');
    return false;
  };

  const openShelfPicker = () => { if (!requireAuth()) return; haptic(); setPickerOpen(true); };
  const toggleWatched = () => { if (!requireAuth()) return; haptic(); onToggleWatched(); };

  const openRateModal = () => { if (!requireAuth()) return; haptic(); setRateModalOpen(true); };
  const closeRateModal = () => setRateModalOpen(false);
  const handleSaveRating = (value: number) => {
    onSaveRating(value);
    setRateModalOpen(false);
  };

  const openReviewComposer = () => {
    if (!requireAuth()) return;
    haptic();
    setReviewComposerOpen(true);
  };

  const shareViaSystem = () => {
    Share.share({
      title,
      message: buildMediaShareMessage(title, year, synopsis),
    }).catch(() => {});
  };

  // Send to chat: the same title format the website sends (TMDB id for films
  // and TV, the canonical book id for books), so either app opens it.
  const sendToChat = () => {
    if (!requireAuth()) return;
    const parsed = parseMediaRouteId(id);
    const mediaId = parsed ? parsed.tmdbId : canonicalBookId(id);
    router.push({
      pathname: '/messages/share',
      params: {
        mediaType,
        mediaId,
        title,
        year: year ? String(year) : '',
        posterUrl: posterUrl ?? '',
      },
    });
  };

  const share = () => {
    haptic();
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Send to chat', 'Share via…', 'Cancel'], cancelButtonIndex: 2, title },
        (index) => {
          if (index === 0) sendToChat();
          else if (index === 1) shareViaSystem();
        },
      );
    } else {
      Alert.alert(title, undefined, [
        { text: 'Send to chat', onPress: sendToChat },
        { text: 'Share via…', onPress: shareViaSystem },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        <ActionPill
          icon="shelves"
          label={inShelf || onOwnShelves > 0 ? 'On Your Shelf' : 'Add to Shelf'}
          active={inShelf || onOwnShelves > 0}
          onPress={openShelfPicker}
        />
        <ActionPill
          icon={watched ? 'check-circle' : 'check-circle-outline'}
          label={mediaType === 'book' ? 'Read' : 'Watched'}
          active={watched}
          onPress={toggleWatched}
        />
        <ActionPill
          icon={rating > 0 ? 'star' : 'star-border'}
          label={rating > 0 ? `Rated ${rating.toFixed(1)} / 10` : 'Rate'}
          active={rating > 0}
          onPress={openRateModal}
        />
        <ActionPill
          icon="rate-review"
          label="Review"
          active={review.length > 0}
          onPress={openReviewComposer}
        />
        <ActionPill icon="ios-share" label="Share" onPress={share} />
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {user ? (
        <ShelfPickerSheet
          visible={pickerOpen}
          onClose={() => setPickerOpen(false)}
          userId={user.id}
          meta={meta}
          inDefaultShelf={inShelf}
          onToggleDefaultShelf={onToggleShelf}
          onCountChange={onCountChange}
        />
      ) : null}

      <RatingModal
        visible={rateModalOpen}
        title={title}
        initialValue={rating}
        onCancel={closeRateModal}
        onSave={handleSaveRating}
      />

      <UniversalReviewComposer
        visible={reviewComposerOpen}
        onClose={() => setReviewComposerOpen(false)}
        onSaved={onReviewSaved}
        mediaId={id}
        mediaType={mediaType}
        title={title}
        posterUrl={posterUrl}
        year={year}
        genres={genres}
        runtime={runtime}
        voteAverage={voteAverage}
        director={director}
      />
    </View>
  );
}

interface ActionPillProps {
  icon:     React.ComponentProps<typeof MaterialIcons>['name'];
  label:    string;
  active?:  boolean;
  onPress:  () => void;
}

function ActionPill({ icon, label, active, onPress }: ActionPillProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.pill, active && styles.pillActive]}
      android_ripple={{ color: 'rgba(255,255,255,0.06)' }}
    >
      {!active && (
        <BlurView tint="dark" intensity={RS.blur.cardLight} style={[StyleSheet.absoluteFill, styles.pillBlur]} />
      )}
      <MaterialIcons
        name={icon}
        size={16}
        color={active ? RS.button.primaryText : RS.colors.textSecondary}
      />
      <Text style={[styles.pillLabel, active && styles.pillLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: RS.spacing.sm,
  },
  row: {
    paddingHorizontal: RS.spacing.md,
    gap:               RS.spacing.xs + 2,
    flexDirection:     'row',
    alignItems:        'center',
  },
  pill: {
    flexDirection:     'row',
    alignItems:        'center',
    gap:               6,
    borderRadius:      RS.button.radius,
    borderWidth:       0.5,
    borderColor:       RS.glass.border,
    paddingHorizontal: 14,
    paddingVertical:   9,
    backgroundColor:   RS.colors.elevated,
    overflow:          'hidden',
  },
  pillBlur: {
    borderRadius: RS.button.radius,
  },
  pillActive: {
    borderColor:     RS.button.primaryBorder,
    backgroundColor: RS.button.primaryFill,
    borderWidth:     1,
  },
  pillLabel: {
    fontSize:   RS.typography.caption,
    fontWeight: '600',
    color:      RS.colors.textSecondary,
  },
  pillLabelActive: {
    color: RS.button.primaryText,
  },
  errorText: {
    marginHorizontal: RS.spacing.md,
    fontSize:         RS.typography.caption + 1,
    color:            '#f87171',
  },
});

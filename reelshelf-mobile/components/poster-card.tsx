import { useState } from 'react';
import Animated from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RS } from '@/constants/theme';
import { usePressLift } from '@/hooks/usePressLift';
import type { MediaType } from '@/data/seedHomeContent';
import { canShelve, useShelfPicker } from '@/contexts/ShelfPickerContext';

export interface PosterCardProps {
  title?:     string;
  year?:      number;
  mediaType?: MediaType;
  posterUrl?: string | null;
  width?:     number;
  height?:    number;
  /** 'sm' = standard carousel card; 'lg' = large featured card */
  size?:      'sm' | 'lg';
  onPress?:   () => void;
  /** Route id (film-…, tv-…, book-…). When set, a long press opens Add to Shelf for this title. */
  mediaId?:   string;
}

export function PosterCard({
  title,
  year,
  mediaType,
  posterUrl,
  width  = RS.card.posterWidth,
  height = RS.card.posterHeight,
  size   = 'sm',
  onPress,
  mediaId,
}: PosterCardProps = {}) {
  const { openShelfPicker } = useShelfPicker();
  const shelvable = canShelve(mediaId) && !!title && !!mediaType;
  const addToShelf = () => {
    if (!shelvable) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    openShelfPicker({
      // some callers pass the database's 'movie'; the app's media type is 'film'
      id: mediaId!, title: title!, posterUrl: posterUrl ?? null, mediaType: (mediaType as string) === 'movie' ? 'film' : mediaType!, year: year ?? 0,
      genres: [], runtime: null, voteAverage: null, director: null,
    });
  };
  const badge   = mediaType ? RS.badge[mediaType] : null;
  const initial = title ? title[0].toUpperCase() : '';

  // A URL can be well-formed but still fail to actually load (404, timeout,
  // transient network drop) — onError catches that and falls back to the
  // same initial-letter treatment already used for a missing posterUrl,
  // rather than a blank rectangle.
  const [broken, setBroken] = useState(false);
  const showFallback = !posterUrl || broken;

  const { style: animStyle, onPressIn, onPressOut } = usePressLift('lift');

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress?.();
  };

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={shelvable ? addToShelf : undefined}
      delayLongPress={380}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={title ? `${title}${year ? `, ${year}` : ''}` : undefined}
      accessibilityHint={shelvable ? 'Opens the title. Hold to add it to a shelf.' : undefined}
      accessibilityActions={shelvable ? [{ name: 'longpress', label: 'Add to Shelf' }] : undefined}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') addToShelf(); }}
    >
      {/* Outer: float shadow + scale transform (no overflow:hidden — iOS shadow requires this) */}
      <Animated.View style={[styles.outer, { width, height, borderRadius: RS.card.radius }, animStyle]}>
        {/* Inner: overflow:hidden clips image + gradient to rounded rect */}
        <View style={styles.inner}>
          {/* The letter placeholder sits underneath, so a cover that is still
              loading shows it instead of a blank tile; the image covers it. */}
          <LinearGradient
            colors={['#1a1a2a', '#0c0c14']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, styles.fallback]}
          >
            {initial ? <Text style={styles.initial}>{initial}</Text> : null}
          </LinearGradient>
          {!showFallback ? (
            <Image
              source={{ uri: posterUrl! }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={200}
              onError={() => setBroken(true)}
            />
          ) : null}

          {!showFallback && (
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)']}
              start={{ x: 0, y: 0.25 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          )}

          {badge && (
            <View style={[styles.badge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.badgeLabel, { color: badge.text }]}>{badge.label}</Text>
            </View>
          )}

          <View style={styles.footer}>
            {title ? (
              <Text
                style={[styles.title, size === 'lg' && styles.titleLg]}
                numberOfLines={2}
              >
                {title}
              </Text>
            ) : null}
            {year ? (
              <Text style={[styles.year, size === 'lg' && styles.yearLg]}>{year}</Text>
            ) : null}
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    // Sprint 4: float shadow — soft, near-invisible, high blur
    shadowColor:   RS.shadow.color,
    shadowOffset:  { width: 0, height: RS.shadow.offsetY },
    shadowOpacity: RS.shadow.opacity,
    shadowRadius:  RS.shadow.radius,
    elevation:     RS.shadow.android,
  },
  inner: {
    flex:            1,
    borderRadius:    RS.card.radius,
    overflow:        'hidden',
    borderWidth:     0.5,
    borderColor:     RS.colors.border,
    justifyContent:  'flex-end',
    backgroundColor: RS.colors.card,
  },
  fallback: {
    alignItems:     'center',
    justifyContent: 'center',
  },
  initial: {
    fontSize:   38,
    fontWeight: '700',
    color:      RS.colors.textMuted,
  },
  badge: {
    position:          'absolute',
    top:               RS.spacing.xs,
    left:              RS.spacing.xs,
    borderRadius:      RS.badge.pillRadius,
    paddingHorizontal: 5,
    paddingVertical:   1,
  },
  badgeLabel: {
    fontSize:      8,
    fontWeight:    '700',
    letterSpacing: 0.5,
  },
  footer: {
    paddingHorizontal: RS.spacing.xs + 2,
    paddingBottom:     RS.spacing.sm,
    gap:               2,
  },
  title: {
    fontSize:   RS.typography.caption,
    fontWeight: '600',
    color:      RS.colors.textPrimary,
    lineHeight: 14,
  },
  titleLg: {
    fontSize:   RS.typography.body,
    fontWeight: '600',
    lineHeight: 20,
  },
  year: {
    fontSize: 10,
    color:    RS.colors.textMuted,
  },
  yearLg: {
    fontSize: RS.typography.caption,
    color:    RS.colors.textSecondary,
  },
});

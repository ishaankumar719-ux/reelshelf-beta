import { useState } from 'react';
import Animated, {
  useAnimatedRef,
  useScrollViewOffset,
} from 'react-native-reanimated';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientAtmosphere } from '@/components/AmbientAtmosphere';
import { ContinueWatchingSection } from '@/components/ContinueWatchingSection';
import { CollectionsSection } from '@/components/CollectionsSection';
import { DailyReel } from '@/components/DailyReel';
import { EditorialHeadline } from '@/components/EditorialHeadline';
import { FadingHeader } from '@/components/FadingHeader';
import { FloatingSearchBar } from '@/components/FloatingSearchBar';
import { HomeFriendsActivityCarousel } from '@/components/HomeFriendsActivityCarousel';
import { HomeLeaderboardPreview } from '@/components/HomeLeaderboardPreview';
import { HomeSignUpCTA } from '@/components/HomeSignUpCTA';
import { RandomPickRow } from '@/components/HomeDiscoverSections';
import { RevealOnMount } from '@/components/RevealOnMount';
import { WelcomeBlock } from '@/components/WelcomeBlock';
import { AtmosphereProvider } from '@/contexts/AtmosphereContext';
import { useAuth } from '@/contexts/AuthContext';
import { RS } from '@/constants/theme';
import { useTabScrollToTop } from '@/hooks/useTabScrollToTop';

export default function HomeScreen() {
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  useTabScrollToTop(scrollRef);
  const scrollY   = useScrollViewOffset(scrollRef);
  const { user, initializing } = useAuth();
  const isAuthenticated = !!user;

  // Pull-to-refresh — most of Home's sections are static editorial seed data
  // with nothing to re-fetch; Because You Loved (inside HomeDiscoverSections)
  // is the one real, live section, so refreshing bumps a signal it depends
  // on rather than reloading the whole screen. Its own re-fetch is fire-
  // and-forget (no completion callback to await), so the spinner clears on
  // a short fixed delay rather than hanging indefinitely.
  const [refreshing, setRefreshing] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshSignal((n) => n + 1);
    setTimeout(() => setRefreshing(false), 600);
  };

  return (
    <AtmosphereProvider>
      {/* Outer wrapper provides dark base background + absolute atmosphere layer */}
      <View style={styles.screen}>

        {/* Cinematic atmosphere — absolute, behind all content, top 38% of screen */}
        <AmbientAtmosphere scrollY={scrollY} />

        {/* SafeAreaView: transparent bg so atmosphere shows through top content */}
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          {/* Header: fixed above scroll, fades gently on scroll (opacity only) */}
          <FadingHeader scrollY={scrollY} />

          {initializing ? (
            // Session still restoring — neither the personalized nor the
            // guest tree renders yet, avoiding a flash of either while the
            // real auth state is still unknown (same pattern as Daily Reel's
            // own `initializing` branch, reusing the one shared AuthContext).
            <Animated.ScrollView contentContainerStyle={styles.content} />
          ) : isAuthenticated ? (
            <Animated.ScrollView
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              contentContainerStyle={styles.content}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={RS.colors.accent} />
              }
            >
              {/* 1 ── Welcome greeting + date */}
              <RevealOnMount delay={0}>
                <WelcomeBlock />
              </RevealOnMount>

              {/* 2 ── Editorial feature headline (serif) */}
              <RevealOnMount delay={60}>
                <EditorialHeadline />
              </RevealOnMount>

              {/* 3 ── Floating search bar — visual centerpiece, no-op this sprint */}
              <RevealOnMount delay={80}>
                <FloatingSearchBar />
              </RevealOnMount>

              {/* 4 ── Continue Watching — real, per-user data (see
                  components/ContinueWatchingSection.tsx, reuses the same
                  fetchCurrentlyEnjoying() query Profile's Currently Enjoying
                  shelf already uses); renders nothing of its own accord when
                  the user has no qualifying title, so no wrapping View/
                  SectionHeader is needed here. */}
              {/* This section deliberately manages its own empty state. Keeping
                  it outside the animation wrapper prevents a blank animated
                  View from leaving an extra gap when there is nothing to resume. */}
              <ContinueWatchingSection refreshSignal={refreshSignal} />

              {/* 5 ── Daily Pick — the page's single discovery focus. Putting
                  it before social activity gives Home a clear first action:
                  find one great story, then catch up with friends. */}
              <RevealOnMount delay={120}>
                <DailyReel />
              </RevealOnMount>

              {/* 6 ── Friends Activity carousel — horizontal, swipeable
                  teaser for the dedicated Activity screen's real "Following"
                  feed (same fetchFollowingActivityFeed call, capped to 10
                  here). Each item is the real, unmodified ActivityCard —
                  poster, reaction tray, inline expand-to-comment, replies,
                  attachments, all already working on the Activity screen.
                  Renders its own empty-state fallback (Find Friends / Invite
                  Friends) when the user follows nobody or has no data yet —
                  never null, unlike Continue Watching/Daily Reel above.
                  Authenticated tree only — absent from the guest branch
                  below, matching Because You Loved. See
                  components/HomeFriendsActivityCarousel.tsx. */}
              <RevealOnMount delay={150}>
                <HomeFriendsActivityCarousel />
              </RevealOnMount>

              {/* 7 ── A compact community moment, with the full leaderboard
                  one tap away instead of hidden in Profile. */}
              <RevealOnMount delay={180}>
                <HomeLeaderboardPreview />
              </RevealOnMount>

              {/* 8 ── A quick way out of decision paralysis. These two tools
                  are intentionally the only Discover features retained on
                  Home: one instant random choice and one editorial deep-dive. */}
              <RevealOnMount delay={210}>
                <RandomPickRow />
              </RevealOnMount>

              <RevealOnMount delay={240}>
                <CollectionsSection refreshSignal={refreshSignal} />
              </RevealOnMount>
            </Animated.ScrollView>
          ) : (
            // Guest Home: a short introduction plus two public browse rows
            // (Random Pick, Collections). The full catalogue lives in Discover.
            <Animated.ScrollView
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              contentContainerStyle={styles.content}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={RS.colors.accent} />
              }
            >
              <RevealOnMount delay={0}>
                <WelcomeBlock />
              </RevealOnMount>

              <RevealOnMount delay={60}>
                <EditorialHeadline />
              </RevealOnMount>

              <RevealOnMount delay={80}>
                <FloatingSearchBar />
              </RevealOnMount>

              <RevealOnMount delay={140}>
                <HomeSignUpCTA
                  headline="Make it yours"
                  body="Create a free account to track what you've watched and read, rate and review, and get picks made for your taste."
                />
              </RevealOnMount>

              {/* Something to browse before signing up (QA #13): both are
                  public and need no account. */}
              <RevealOnMount delay={180}>
                <RandomPickRow />
              </RevealOnMount>

              <RevealOnMount delay={210}>
                <CollectionsSection refreshSignal={refreshSignal} />
              </RevealOnMount>
            </Animated.ScrollView>
          )}
        </SafeAreaView>
      </View>
    </AtmosphereProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex:            1,
    backgroundColor: RS.colors.base,  // dark base for area below atmosphere
  },
  safeArea: {
    flex:            1,
    backgroundColor: 'transparent',   // let atmosphere gradient show through top content
  },
  content: {
    // Home is editorial, but 72px between every block made the opening feel
    // unfinished before a tester reached the first useful content.
    gap:           RS.spacing.xl,
    paddingBottom: RS.tabBar.contentBottomPad,  // floating tab bar is position:absolute — must pad manually
  },
});

import { useScrollToTop } from '@react-navigation/native';
import type { RefObject } from 'react';

/**
 * Tapping the tab bar item of the tab you're already on scrolls its main list
 * back to the top (standard iOS behaviour). Works with ScrollView, FlatList,
 * SectionList and reanimated's useAnimatedRef. Does nothing on screens that
 * aren't the first screen of a tab.
 */
export function useTabScrollToTop(ref: RefObject<unknown>) {
  // useScrollToTop accepts any ref whose current has scrollTo / scrollToOffset /
  // getScrollResponder; reanimated refs and list refs both qualify at runtime.
  useScrollToTop(ref as Parameters<typeof useScrollToTop>[0]);
}

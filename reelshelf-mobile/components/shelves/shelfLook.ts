// The Round 5 shelf look and the Round 4 object sizes, in one place so the shelf, the
// pulled-out title and the neighbour rail always agree.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { ShelfItem } from '@/lib/supabase/shelves';
import { fallbackSpineColor, getSpineColor, watchSpineColor, type SpineColor } from '@/lib/shelves/spineColor';
import type { Kind } from './shelfSizes';

export { bookDepth, hash, kindOf, objectSize, shelfSize, type Kind } from './shelfSizes';

export const BAND: Record<Kind, string> = { film: 'FILM', tv: 'TV', book: '' };
export const TYPE_LABEL: Record<Kind, string> = { film: 'Film', tv: 'TV series', book: 'Book' };
export const TYPE_COLOR: Record<Kind, string> = { film: '#4fd1a5', tv: '#9cc4ff', book: '#e8c27a' };

// Oswald and Libre Baskerville in the prototype; the closest faces already on iPhone.
export const FONT_SPINE = Platform.select({ ios: 'AvenirNextCondensed-DemiBold', default: 'sans-serif-condensed' });
export const FONT_SERIF = Platform.select({ ios: 'Baskerville-Bold', default: 'serif' });

/** Spine colour from the title's cover; a stable cloth colour until it's ready. */
export function useSpineColor(item: Pick<ShelfItem, 'poster' | 'title' | 'key'>): SpineColor {
  const [c, setC] = useState<SpineColor>(() => getSpineColor(item.poster) ?? fallbackSpineColor(item.title + item.key));
  useEffect(() => {
    const cached = getSpineColor(item.poster);
    setC(cached ?? fallbackSpineColor(item.title + item.key));
    return watchSpineColor(item.poster, setC);
  }, [item.poster, item.title, item.key]);
  return c;
}

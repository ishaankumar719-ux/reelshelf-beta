// Where ReelShelf's Privacy Policy, Terms and contact live. The pages are on
// the website (/privacy, /terms), so these are null until EXPO_PUBLIC_WEB_URL
// is set — callers then show plain text instead of a broken link.
import { webUrl } from '@/lib/webUrl';

export const PRIVACY_URL = webUrl('/privacy');
export const TERMS_URL = webUrl('/terms');
export const CONTACT_EMAIL = 'thereelshelf@outlook.com';

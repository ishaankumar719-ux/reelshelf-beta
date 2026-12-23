// Report and Block for profiles, reviews and comments (QA #4, App Store guideline 1.2).
// Reports go to public.content_reports (only admins can read them). Blocking reuses the
// existing block_user / unblock_user RPCs that Messages already uses, so one block
// covers messages and content.
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { blockUser, unblockUser, type ReportReason } from '@/lib/messaging/api';
import { supabase } from '@/lib/supabase/client';

export type ReportTarget = 'profile' | 'review' | 'comment';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'self_harm', label: 'Self-harm' },
  { value: 'other', label: 'Something else' },
];

export function pickOption(title: string, options: string[], destructiveIndex?: number): Promise<number | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title, options: [...options, 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: destructiveIndex },
        (i) => resolve(i === options.length ? null : i),
      );
    } else {
      Alert.alert(title, undefined, [
        ...options.map((label, i) => ({ text: label, onPress: () => resolve(i) })),
        { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) },
      ]);
    }
  });
}

// ── Blocked users: one shared, cached set so lists can hide blocked people's content ──
let blockedCache: Set<string> | null = null;
let blockedLoad: Promise<Set<string>> | null = null;
const listeners = new Set<(ids: Set<string>) => void>();

function publish(ids: Set<string>) {
  blockedCache = ids;
  listeners.forEach((fn) => fn(ids));
}

export async function loadBlockedIds(force = false): Promise<Set<string>> {
  if (!supabase) return new Set();
  if (blockedCache && !force) return blockedCache;
  if (blockedLoad && !force) return blockedLoad;
  const client = supabase;
  blockedLoad = (async () => {
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) return new Set<string>();
    const { data } = await client.from('user_blocks').select('blocked_id').eq('blocker_id', auth.user.id);
    return new Set((data ?? []).map((r) => r.blocked_id as string));
  })();
  const ids = await blockedLoad.finally(() => { blockedLoad = null; });
  publish(ids);
  return ids;
}

/** Clears the cache on sign-out or account switch. */
export function resetBlockedIds() {
  blockedCache = null;
  listeners.forEach((fn) => fn(new Set()));
}

/** The set of user ids the signed-in user has blocked; updates when they block or unblock. */
export function useBlockedIds(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(blockedCache ?? new Set());
  useEffect(() => {
    listeners.add(setIds);
    void loadBlockedIds();
    return () => { listeners.delete(setIds); };
  }, []);
  return ids;
}

// ── Actions ──────────────────────────────────────────────────────────────────
export async function reportContent(params: {
  targetType: ReportTarget;
  targetId: string;
  reportedUserId: string;
  reason: ReportReason;
}): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Something went wrong. Please try again.' };
  const { error } = await supabase.from('content_reports').insert({
    target_type: params.targetType,
    target_id: params.targetId,
    reported_user_id: params.reportedUserId,
    reason: params.reason,
  });
  return { error: error ? 'Could not send your report. Please try again.' : null };
}

const TARGET_NOUN: Record<ReportTarget, string> = { profile: 'profile', review: 'review', comment: 'comment' };

/** Asks for a reason, files the report, and confirms. */
export async function promptReport(targetType: ReportTarget, targetId: string, reportedUserId: string): Promise<void> {
  const choice = await pickOption(`Why are you reporting this ${TARGET_NOUN[targetType]}?`, REPORT_REASONS.map((r) => r.label));
  if (choice == null) return;
  const { error } = await reportContent({ targetType, targetId, reportedUserId, reason: REPORT_REASONS[choice].value });
  if (error) {
    Alert.alert('Report not sent', error);
    return;
  }
  Alert.alert('Thanks for reporting', "The ReelShelf team will review it privately within 24 hours. They aren't told who reported it.");
}

/** Confirms, then blocks. Blocked people can't message you, and their reviews and comments are hidden from you. */
export function promptBlock(userId: string, name: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `Block ${name}?`,
      "They won't be able to message you, and you won't see their reviews or comments. They aren't told.",
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            if (!supabase) { resolve(false); return; }
            try {
              await blockUser(supabase, userId);
              const next = new Set(blockedCache ?? []);
              next.add(userId);
              publish(next);
              resolve(true);
            } catch {
              Alert.alert('Could not block', 'Please try again.');
              resolve(false);
            }
          },
        },
      ],
    );
  });
}

export async function unblock(userId: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    await unblockUser(supabase, userId);
    const next = new Set(blockedCache ?? []);
    next.delete(userId);
    publish(next);
    return true;
  } catch {
    Alert.alert('Could not unblock', 'Please try again.');
    return false;
  }
}

/** The ⋯ menu for someone else's review or comment. */
export async function openContentMenu(params: {
  targetType: Exclude<ReportTarget, 'profile'>;
  targetId: string;
  authorId: string;
  authorName: string;
}): Promise<void> {
  const noun = TARGET_NOUN[params.targetType];
  const choice = await pickOption(params.authorName, [`Report ${noun}`, `Block ${params.authorName}`], 1);
  if (choice === 0) await promptReport(params.targetType, params.targetId, params.authorId);
  if (choice === 1) await promptBlock(params.authorId, params.authorName);
}

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { useOnlineStatus } from './useOfflineAndPwa';

export type RealtimeStatus = 'live' | 'offline' | 'idle';

const REALTIME_TABLES = [
  'expenses',
  'settlements',
  'comments',
  'notifications',
  'mess_attendance',
  'recurring_rules',
] as const;

const INVALIDATE_KEYS: readonly string[][] = [
  ['groups'],
  ['group'],
  ['expenses'],
  ['expense'],
  ['balances'],
  ['settle-plan'],
  ['settlements'],
  ['activity'],
  ['notifications'],
  ['friends'],
  ['mess'],
  ['recurring'],
];

/**
 * Subscribes cleanly to Supabase Realtime postgres_changes when authenticated & online,
 * debouncing invalidation of TanStack Query ledger & notification caches.
 */
export function useRealtimeSync(userId: string | null): RealtimeStatus {
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const configured = isSupabaseConfigured();
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!userId || !online || !configured) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const scheduleInvalidate = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        for (const key of INVALIDATE_KEYS) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }, 250);
    };

    let channel = supabase.channel(`splitit-sync-${userId}`);
    for (const table of REALTIME_TABLES) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleInvalidate
      );
    }

    channel.subscribe();

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [configured, online, queryClient, userId]);

  if (!online) return 'offline';
  if (userId && configured) return 'live';
  return 'idle';
}

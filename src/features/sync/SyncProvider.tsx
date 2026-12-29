import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { refreshSyncStoreSnapshot, syncWithRemote } from '@/lib/offline/sync-service';
import { useSyncStore } from '@/store/sync-store';

const AUTO_RETRY_INTERVAL_MS = 45_000;

/**
 * Orchestre automatiquement la synchronisation SQLite <-> Supabase :
 * - à l'ouverture de session ;
 * - lors du retour au premier plan de l'application ;
 * - périodiquement uniquement lorsque le mode hors ligne est actif ou que des mutations attendent.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isOffline = useSyncStore((state) => state.isOffline);
  const pendingCount = useSyncStore((state) => state.pendingCount);

  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    const runSync = async () => {
      const summary = await syncWithRemote(userId);
      if (summary && (summary.syncedCount > 0 || !summary.stoppedOffline)) {
        await queryClient.invalidateQueries();
      }
    };

    void refreshSyncStoreSnapshot(userId).then(() => runSync());

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void runSync();
      }
    });

    return () => {
      sub.remove();
    };
  }, [queryClient, user?.id]);

  useEffect(() => {
    const userId = user?.id;
    if (!userId || (!isOffline && pendingCount === 0)) {
      return;
    }

    const timerId = setInterval(() => {
      void syncWithRemote(userId).then((summary) => {
        if (summary && summary.syncedCount > 0) {
          void queryClient.invalidateQueries();
        }
      });
    }, AUTO_RETRY_INTERVAL_MS);

    return () => {
      clearInterval(timerId);
    };
  }, [isOffline, pendingCount, queryClient, user?.id]);

  return children;
}

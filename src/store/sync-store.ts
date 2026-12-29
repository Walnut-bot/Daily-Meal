import { create } from 'zustand';

import type { SyncOutboxEntry } from '@/domain/entities/sync';

interface SyncStoreState {
  isOffline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  pendingCount: number;
  failedCount: number;
  conflictEntries: SyncOutboxEntry[];
  failedEntries: SyncOutboxEntry[];
  lastError: string | null;
  setOffline: (offline: boolean) => void;
  setSyncing: (syncing: boolean) => void;
  setSnapshot: (snapshot: {
    isOffline: boolean;
    lastSyncedAt: string | null;
    pendingCount: number;
    failedEntries: SyncOutboxEntry[];
    conflictEntries: SyncOutboxEntry[];
    lastError: string | null;
  }) => void;
  reset: () => void;
}

export const useSyncStore = create<SyncStoreState>((set) => ({
  isOffline: false,
  isSyncing: false,
  lastSyncedAt: null,
  pendingCount: 0,
  failedCount: 0,
  conflictEntries: [],
  failedEntries: [],
  lastError: null,
  setOffline: (isOffline) => set({ isOffline }),
  setSyncing: (isSyncing) => set({ isSyncing }),
  setSnapshot: (snapshot) =>
    set({
      isOffline: snapshot.isOffline,
      lastSyncedAt: snapshot.lastSyncedAt,
      pendingCount: snapshot.pendingCount,
      failedCount: snapshot.failedEntries.length,
      failedEntries: snapshot.failedEntries,
      conflictEntries: snapshot.conflictEntries,
      lastError: snapshot.lastError,
    }),
  reset: () =>
    set({
      isOffline: false,
      isSyncing: false,
      lastSyncedAt: null,
      pendingCount: 0,
      failedCount: 0,
      conflictEntries: [],
      failedEntries: [],
      lastError: null,
    }),
}));

import type { SyncOutboxEntry } from '../entities/sync';

export interface SyncQueuePort {
  enqueue(entry: Omit<SyncOutboxEntry, 'id' | 'status' | 'errorMessage'>): Promise<SyncOutboxEntry>;
  listPending(): Promise<SyncOutboxEntry[]>;
  markCompleted(entryId: string): Promise<void>;
  markConflict(entryId: string, reason: string): Promise<void>;
  markFailed(entryId: string, errorMessage: string): Promise<void>;
}

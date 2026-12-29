import { describe, expect, it } from 'vitest';

import type { SyncOutboxEntry } from '@/domain/entities/sync';
import type { SyncQueuePort } from '@/domain/ports/sync-queue';
import {
  coalesceOutboxMutation,
  detectTimestampConflict,
  isLikelyNetworkError,
  processSyncOutboxBatch,
} from '@/domain/services/sync-engine';

class InMemorySyncQueue implements SyncQueuePort {
  items: SyncOutboxEntry[] = [];
  private seq = 0;

  async enqueue(
    entry: Omit<SyncOutboxEntry, 'id' | 'status' | 'errorMessage'>,
  ): Promise<SyncOutboxEntry> {
    const created: SyncOutboxEntry = {
      ...entry,
      id: `q-${(this.seq += 1)}`,
      status: 'pending',
      errorMessage: null,
    };
    this.items.push(created);
    return created;
  }

  async listPending(): Promise<SyncOutboxEntry[]> {
    return this.items.filter((i) => i.status === 'pending');
  }

  async markCompleted(entryId: string): Promise<void> {
    this.items = this.items.filter((i) => i.id !== entryId);
  }

  async markConflict(entryId: string, reason: string): Promise<void> {
    const item = this.items.find((i) => i.id === entryId);
    if (item) {
      item.status = 'conflict';
      item.errorMessage = reason;
    }
  }

  async markFailed(entryId: string, errorMessage: string): Promise<void> {
    const item = this.items.find((i) => i.id === entryId);
    if (item) {
      item.status = 'failed';
      item.errorMessage = errorMessage;
    }
  }
}

describe('sync-engine (Phase 11)', () => {
  it('détecte les erreurs réseau sans confondre les erreurs de validation ou RLS', () => {
    expect(isLikelyNetworkError(new Error('TypeError: Network request failed'))).toBe(true);
    expect(isLikelyNetworkError(new Error('Failed to fetch'))).toBe(true);
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    expect(isLikelyNetworkError(abortErr)).toBe(true);

    expect(isLikelyNetworkError(new Error('permission denied for table recipes'))).toBe(false);
    expect(isLikelyNetworkError(new Error('violates check constraint'))).toBe(false);
  });

  it('coalesce les mutations successives pour éviter les doublons et annule create+delete', () => {
    const baseCreate: SyncOutboxEntry = {
      id: 'e1',
      entityType: 'recipe',
      entityId: 'r1',
      operation: 'create',
      payloadJson: '{"title":"v1"}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T10:00:00.000Z',
      status: 'pending',
      errorMessage: null,
    };

    // create + update => create avec nouveau payload
    const merged = coalesceOutboxMutation([baseCreate], {
      entityType: 'recipe',
      entityId: 'r1',
      operation: 'update',
      payloadJson: '{"title":"v2"}',
      baseUpdatedAt: '2026-12-28T10:00:00.000Z',
      clientTimestamp: '2026-12-28T10:01:00.000Z',
    });
    expect(merged).toEqual({
      kind: 'replace',
      targetId: 'e1',
      operation: 'create',
      payloadJson: '{"title":"v2"}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T10:01:00.000Z',
    });

    // create + delete => annulation complète
    const cancelled = coalesceOutboxMutation([baseCreate], {
      entityType: 'recipe',
      entityId: 'r1',
      operation: 'delete',
      payloadJson: '{}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T10:02:00.000Z',
    });
    expect(cancelled).toEqual({ kind: 'drop_both', targetId: 'e1' });

    // update + update => conserve baseUpdatedAt initial pour ne pas masquer un conflit
    const baseUpdate: SyncOutboxEntry = {
      ...baseCreate,
      operation: 'update',
      baseUpdatedAt: '2026-12-28T09:00:00.000Z',
    };
    const mergedUpdate = coalesceOutboxMutation([baseUpdate], {
      entityType: 'recipe',
      entityId: 'r1',
      operation: 'update',
      payloadJson: '{"title":"v3"}',
      baseUpdatedAt: '2026-12-28T10:00:00.000Z',
      clientTimestamp: '2026-12-28T10:03:00.000Z',
    });
    expect(mergedUpdate).toMatchObject({
      kind: 'replace',
      operation: 'update',
      baseUpdatedAt: '2026-12-28T09:00:00.000Z',
    });

    // Ne fusionne jamais par-dessus un conflit en attente d'arbitrage
    const conflictEntry: SyncOutboxEntry = { ...baseUpdate, status: 'conflict' };
    expect(
      coalesceOutboxMutation([conflictEntry], {
        entityType: 'recipe',
        entityId: 'r1',
        operation: 'update',
        payloadJson: '{"title":"v4"}',
        baseUpdatedAt: '2026-12-28T10:00:00.000Z',
        clientTimestamp: '2026-12-28T10:04:00.000Z',
      }),
    ).toEqual({ kind: 'enqueue' });
  });

  it('détecte les conflits par horodatage', () => {
    expect(detectTimestampConflict('2026-12-28T10:00:00.000Z', '2026-12-28T10:05:00.000Z')).toBe(
      true,
    );
    expect(detectTimestampConflict('2026-12-28T10:00:00.000Z', '2026-12-28T10:00:00.000Z')).toBe(
      false,
    );
    expect(detectTimestampConflict('2026-12-28T10:05:00.000Z', '2026-12-28T10:00:00.000Z')).toBe(
      false,
    );
    expect(detectTimestampConflict(null, '2026-12-28T10:05:00.000Z')).toBe(false);
  });

  it('traite la file en FIFO, isole les conflits et s’arrête proprement hors ligne', async () => {
    const queue = new InMemorySyncQueue();
    await queue.enqueue({
      entityType: 'recipe',
      entityId: 'r2',
      operation: 'update',
      payloadJson: '{}',
      baseUpdatedAt: '2026-12-28T09:00:00.000Z',
      clientTimestamp: '2026-12-28T10:02:00.000Z',
    });
    await queue.enqueue({
      entityType: 'recipe',
      entityId: 'r1',
      operation: 'create',
      payloadJson: '{}',
      baseUpdatedAt: null,
      clientTimestamp: '2026-12-28T10:01:00.000Z',
    });
    await queue.enqueue({
      entityType: 'pantry_item',
      entityId: 'p1',
      operation: 'delete',
      payloadJson: '{}',
      baseUpdatedAt: '2026-12-28T09:00:00.000Z',
      clientTimestamp: '2026-12-28T10:03:00.000Z',
    });

    const pushedOrder: string[] = [];
    const summary = await processSyncOutboxBatch(queue, {
      pushEntry: async (entry) => {
        pushedOrder.push(entry.entityId);
        if (entry.entityId === 'r1')
          return { status: 'synced', remoteUpdatedAt: '2026-12-28T10:05:00.000Z' };
        if (entry.entityId === 'r2') return { status: 'conflict', reason: 'Modifié ailleurs' };
        return { status: 'offline' };
      },
    });

    expect(pushedOrder).toEqual(['r1', 'r2', 'p1']);
    expect(summary).toEqual({
      syncedCount: 1,
      conflictCount: 1,
      failedCount: 0,
      remainingCount: 1,
      stoppedOffline: true,
    });
    expect(queue.items.map((i) => ({ id: i.entityId, status: i.status }))).toEqual([
      { id: 'r2', status: 'conflict' },
      { id: 'p1', status: 'pending' },
    ]);
  });
});

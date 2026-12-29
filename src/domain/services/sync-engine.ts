import type { SyncEntityType, SyncOperation, SyncOutboxEntry } from '../entities/sync';
import type { SyncQueuePort } from '../ports/sync-queue';

export function isLikelyNetworkError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof Error) {
    if (error.name === 'AbortError') return true;
    const msg = error.message.toLowerCase();
    return (
      msg.includes('network request failed') ||
      msg.includes('failed to fetch') ||
      msg.includes('fetch failed') ||
      msg.includes('networkerror') ||
      msg.includes('load failed') ||
      msg.includes('econnrefused') ||
      msg.includes('enotfound') ||
      msg.includes('etimedout') ||
      msg.includes('offline') ||
      msg.includes('connexion') ||
      msg.includes('internet') ||
      msg.includes('hors ligne')
    );
  }
  return false;
}

export type CoalesceDecision =
  | { kind: 'enqueue' }
  | {
      kind: 'replace';
      targetId: string;
      operation: SyncOperation;
      payloadJson: string;
      baseUpdatedAt: string | null;
      clientTimestamp: string;
    }
  | { kind: 'drop_both'; targetId: string };

/**
 * Fusionne ou annule des mutations locales successives sur la même entité
 * afin d'éviter les doublons dans `sync_outbox` et de préserver `baseUpdatedAt`.
 */
export function coalesceOutboxMutation(
  existingForEntity: readonly SyncOutboxEntry[],
  incoming: {
    entityType: SyncEntityType;
    entityId: string;
    operation: SyncOperation;
    payloadJson: string;
    baseUpdatedAt: string | null;
    clientTimestamp: string;
  },
): CoalesceDecision {
  // On ne fusionne jamais par-dessus un conflit en attente de décision utilisateur
  const mergeable = existingForEntity.find(
    (entry) => entry.status === 'pending' || entry.status === 'failed',
  );

  if (!mergeable) {
    return { kind: 'enqueue' };
  }

  if (mergeable.operation === 'create' && incoming.operation === 'delete') {
    return { kind: 'drop_both', targetId: mergeable.id };
  }

  if (mergeable.operation === 'create' && incoming.operation === 'update') {
    return {
      kind: 'replace',
      targetId: mergeable.id,
      operation: 'create',
      payloadJson: incoming.payloadJson,
      baseUpdatedAt: null,
      clientTimestamp: incoming.clientTimestamp,
    };
  }

  if (mergeable.operation === 'update' && incoming.operation === 'update') {
    return {
      kind: 'replace',
      targetId: mergeable.id,
      operation: 'update',
      payloadJson: incoming.payloadJson,
      // On conserve l'horodatage de base initial pour ne jamais masquer un conflit serveur
      baseUpdatedAt: mergeable.baseUpdatedAt ?? incoming.baseUpdatedAt,
      clientTimestamp: incoming.clientTimestamp,
    };
  }

  if (mergeable.operation === 'update' && incoming.operation === 'delete') {
    return {
      kind: 'replace',
      targetId: mergeable.id,
      operation: 'delete',
      payloadJson: incoming.payloadJson,
      baseUpdatedAt: mergeable.baseUpdatedAt ?? incoming.baseUpdatedAt,
      clientTimestamp: incoming.clientTimestamp,
    };
  }

  if (mergeable.operation === 'delete' && incoming.operation === 'delete') {
    return {
      kind: 'replace',
      targetId: mergeable.id,
      operation: 'delete',
      payloadJson: incoming.payloadJson,
      baseUpdatedAt: mergeable.baseUpdatedAt ?? incoming.baseUpdatedAt,
      clientTimestamp: incoming.clientTimestamp,
    };
  }

  return { kind: 'enqueue' };
}

/**
 * Détecte un conflit de modification concurrente :
 * si le serveur dispose d'une version plus récente que la version connue localement
 * au moment de la modification hors ligne, retourne `true` (aucun écrasement silencieux).
 */
export function detectTimestampConflict(
  baseUpdatedAt: string | null,
  remoteUpdatedAt: string | null,
): boolean {
  if (!baseUpdatedAt || !remoteUpdatedAt) return false;
  const baseMs = Date.parse(baseUpdatedAt);
  const remoteMs = Date.parse(remoteUpdatedAt);
  if (!Number.isFinite(baseMs) || !Number.isFinite(remoteMs)) return false;
  return remoteMs > baseMs + 1; // tolérance 1 ms pour arrondis ISO
}

export type PushOutcome =
  | { status: 'synced'; remoteUpdatedAt: string | null }
  | { status: 'conflict'; reason: string }
  | { status: 'offline' }
  | { status: 'failed'; errorMessage: string };

export interface SyncRemotePushAdapter {
  pushEntry(entry: SyncOutboxEntry): Promise<PushOutcome>;
}

export interface SyncBatchSummary {
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  remainingCount: number;
  stoppedOffline: boolean;
}

/**
 * Exécute la file d'attente `sync_outbox` dans l'ordre chronologique (FIFO).
 * S'arrête proprement à la première perte de réseau sans perdre aucune mutation.
 */
export async function processSyncOutboxBatch(
  queue: SyncQueuePort,
  remote: SyncRemotePushAdapter,
): Promise<SyncBatchSummary> {
  const pending = await queue.listPending();
  const ordered = [...pending].sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp));

  let syncedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;
  let stoppedOffline = false;
  const conflictedEntities = new Set<string>();

  for (let i = 0; i < ordered.length; i += 1) {
    const entry = ordered[i];
    if (!entry) continue;

    const entityKey = `${entry.entityType}:${entry.entityId}`;
    if (conflictedEntities.has(entityKey)) {
      continue;
    }

    let outcome: PushOutcome;
    try {
      outcome = await remote.pushEntry(entry);
    } catch (err) {
      outcome = isLikelyNetworkError(err)
        ? { status: 'offline' }
        : {
            status: 'failed',
            errorMessage:
              err instanceof Error ? err.message : 'Erreur inattendue lors de la synchronisation.',
          };
    }

    if (outcome.status === 'offline') {
      stoppedOffline = true;
      break;
    }

    if (outcome.status === 'synced') {
      await queue.markCompleted(entry.id);
      syncedCount += 1;
      continue;
    }

    if (outcome.status === 'conflict') {
      await queue.markConflict(entry.id, outcome.reason);
      conflictCount += 1;
      conflictedEntities.add(entityKey);
      continue;
    }

    await queue.markFailed(entry.id, outcome.errorMessage);
    failedCount += 1;
  }

  const remaining = await queue.listPending();
  return {
    syncedCount,
    conflictCount,
    failedCount,
    remainingCount: remaining.length,
    stoppedOffline,
  };
}

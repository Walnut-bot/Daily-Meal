import type {
  SyncEntityType,
  SyncEntryStatus,
  SyncOperation,
  SyncOutboxEntry,
} from '@/domain/entities/sync';
import type { SyncQueuePort } from '@/domain/ports/sync-queue';
import { coalesceOutboxMutation } from '@/domain/services/sync-engine';
import { generateClientUuid } from '@/lib/utils/uuid';

import type { LocalSqlExecutor } from './database';

interface OutboxRow {
  id: string;
  user_id: string;
  entity_type: string;
  entity_id: string;
  operation: string;
  payload_json: string;
  base_updated_at: string | null;
  client_timestamp: string;
  status: string;
  error_message: string | null;
}

function mapOutboxRow(row: OutboxRow): SyncOutboxEntry {
  return {
    id: row.id,
    entityType: row.entity_type as SyncEntityType,
    entityId: row.entity_id,
    operation: row.operation as SyncOperation,
    payloadJson: row.payload_json,
    baseUpdatedAt: row.base_updated_at,
    clientTimestamp: row.client_timestamp,
    status: row.status as SyncEntryStatus,
    errorMessage: row.error_message,
  };
}

export class SqliteSyncQueue implements SyncQueuePort {
  private readonly db: LocalSqlExecutor;
  private readonly userId: string;

  constructor(db: LocalSqlExecutor, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  async enqueue(
    entry: Omit<SyncOutboxEntry, 'id' | 'status' | 'errorMessage'>,
  ): Promise<SyncOutboxEntry> {
    const existingRows = await this.db.getAll<OutboxRow>(
      `SELECT * FROM sync_outbox
       WHERE user_id = ? AND entity_type = ? AND entity_id = ?
       ORDER BY client_timestamp ASC`,
      [this.userId, entry.entityType, entry.entityId],
    );

    const decision = coalesceOutboxMutation(existingRows.map(mapOutboxRow), entry);

    if (decision.kind === 'drop_both') {
      await this.db.run('DELETE FROM sync_outbox WHERE id = ? AND user_id = ?', [
        decision.targetId,
        this.userId,
      ]);
      return {
        ...entry,
        id: decision.targetId,
        status: 'pending',
        errorMessage: null,
      };
    }

    if (decision.kind === 'replace') {
      await this.db.run(
        `UPDATE sync_outbox
         SET operation = ?, payload_json = ?, base_updated_at = ?, client_timestamp = ?, status = 'pending', error_message = NULL
         WHERE id = ? AND user_id = ?`,
        [
          decision.operation,
          decision.payloadJson,
          decision.baseUpdatedAt,
          decision.clientTimestamp,
          decision.targetId,
          this.userId,
        ],
      );
      return {
        id: decision.targetId,
        entityType: entry.entityType,
        entityId: entry.entityId,
        operation: decision.operation,
        payloadJson: decision.payloadJson,
        baseUpdatedAt: decision.baseUpdatedAt,
        clientTimestamp: decision.clientTimestamp,
        status: 'pending',
        errorMessage: null,
      };
    }

    const id = generateClientUuid();
    await this.db.run(
      `INSERT INTO sync_outbox
       (id, user_id, entity_type, entity_id, operation, payload_json, base_updated_at, client_timestamp, status, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL)`,
      [
        id,
        this.userId,
        entry.entityType,
        entry.entityId,
        entry.operation,
        entry.payloadJson,
        entry.baseUpdatedAt,
        entry.clientTimestamp,
      ],
    );

    return {
      ...entry,
      id,
      status: 'pending',
      errorMessage: null,
    };
  }

  async listPending(): Promise<SyncOutboxEntry[]> {
    const rows = await this.db.getAll<OutboxRow>(
      `SELECT * FROM sync_outbox
       WHERE user_id = ? AND status = 'pending'
       ORDER BY client_timestamp ASC`,
      [this.userId],
    );
    return rows.map(mapOutboxRow);
  }

  async listConflicts(): Promise<SyncOutboxEntry[]> {
    const rows = await this.db.getAll<OutboxRow>(
      `SELECT * FROM sync_outbox
       WHERE user_id = ? AND status = 'conflict'
       ORDER BY client_timestamp ASC`,
      [this.userId],
    );
    return rows.map(mapOutboxRow);
  }

  async listFailed(): Promise<SyncOutboxEntry[]> {
    const rows = await this.db.getAll<OutboxRow>(
      `SELECT * FROM sync_outbox
       WHERE user_id = ? AND status = 'failed'
       ORDER BY client_timestamp ASC`,
      [this.userId],
    );
    return rows.map(mapOutboxRow);
  }

  async getDirtyEntityIds(entityType: SyncEntityType): Promise<Set<string>> {
    const rows = await this.db.getAll<{ entity_id: string }>(
      `SELECT DISTINCT entity_id FROM sync_outbox
       WHERE user_id = ? AND entity_type = ? AND status IN ('pending', 'failed', 'conflict', 'syncing')`,
      [this.userId, entityType],
    );
    return new Set(rows.map((r) => r.entity_id));
  }

  async getEntryById(entryId: string): Promise<SyncOutboxEntry | null> {
    const row = await this.db.getFirst<OutboxRow>(
      'SELECT * FROM sync_outbox WHERE id = ? AND user_id = ?',
      [entryId, this.userId],
    );
    return row ? mapOutboxRow(row) : null;
  }

  async markCompleted(entryId: string): Promise<void> {
    await this.db.run('DELETE FROM sync_outbox WHERE id = ? AND user_id = ?', [
      entryId,
      this.userId,
    ]);
  }

  async markConflict(entryId: string, reason: string): Promise<void> {
    await this.db.run(
      `UPDATE sync_outbox SET status = 'conflict', error_message = ? WHERE id = ? AND user_id = ?`,
      [reason, entryId, this.userId],
    );
  }

  async markFailed(entryId: string, errorMessage: string): Promise<void> {
    await this.db.run(
      `UPDATE sync_outbox SET status = 'failed', error_message = ? WHERE id = ? AND user_id = ?`,
      [errorMessage, entryId, this.userId],
    );
  }

  async retryFailedEntries(): Promise<void> {
    await this.db.run(
      `UPDATE sync_outbox SET status = 'pending', error_message = NULL WHERE user_id = ? AND status = 'failed'`,
      [this.userId],
    );
  }
}

export type SyncEntityType =
  'recipe' | 'ingredient' | 'pantry_item' | 'meal_plan' | 'meal_plan_entry' | 'shopping_list_item';

export type SyncOperation = 'create' | 'update' | 'delete';

export type SyncEntryStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export interface SyncOutboxEntry {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payloadJson: string;
  baseUpdatedAt: string | null;
  clientTimestamp: string;
  status: SyncEntryStatus;
  errorMessage: string | null;
}

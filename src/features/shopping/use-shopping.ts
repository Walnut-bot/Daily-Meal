import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { PantryQuantity } from '@/domain/entities/pantry-item';
import type { ShoppingListItem } from '@/domain/entities/shopping';
import { useAuth } from '@/features/auth/auth-context';
import { usePantryRepository } from '@/features/pantry/use-pantry';
import { OfflineShoppingRepository } from '@/lib/offline/offline-repositories';

export function useShoppingRepository() {
  return useMemo(() => new OfflineShoppingRepository(), []);
}

export function useUserShoppingListQuery() {
  const { user } = useAuth();
  const repo = useShoppingRepository();

  return useQuery({
    queryKey: ['shopping-list', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      return repo.listForUser(user.id);
    },
  });
}

export function useSaveShoppingItemsMutation() {
  const { user } = useAuth();
  const repo = useShoppingRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (items: ShoppingListItem[]) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      return repo.saveMany(items);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shopping-list', user?.id] });
    },
  });
}

export function useToggleShoppingItemMutation() {
  const { user } = useAuth();
  const repo = useShoppingRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { itemId: string; isPurchased: boolean }) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      await repo.togglePurchased(user.id, params.itemId, params.isPurchased);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shopping-list', user?.id] });
    },
  });
}

export function useDeleteShoppingItemMutation() {
  const { user } = useAuth();
  const repo = useShoppingRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (itemId: string) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      await repo.delete(user.id, itemId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shopping-list', user?.id] });
    },
  });
}

export interface TransferItemAction {
  shoppingItemId: string;
  ingredientId: string;
  quantity: PantryQuantity;
  existingExpirationDate: string | null;
}

export function useTransferPurchasedToPantryMutation() {
  const { user } = useAuth();
  const shoppingRepo = useShoppingRepository();
  const pantryRepo = usePantryRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      transfers: readonly TransferItemAction[];
      removeFromListAfterTransfer: boolean;
    }) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }

      for (const action of params.transfers) {
        await pantryRepo.save({
          userId: user.id,
          ingredientId: action.ingredientId,
          quantity: action.quantity,
          expirationDate: action.existingExpirationDate,
        });

        if (params.removeFromListAfterTransfer) {
          await shoppingRepo.delete(user.id, action.shoppingItemId);
        }
      }

      return params.transfers.length;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pantry', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['shopping-list', user?.id] }),
      ]);
    },
  });
}

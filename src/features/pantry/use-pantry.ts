import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { UpsertPantryItemInput } from '@/domain/ports/pantry-repository';
import { useAuth } from '@/features/auth/auth-context';
import { OfflinePantryRepository } from '@/lib/offline/offline-repositories';

export function usePantryRepository() {
  return useMemo(() => new OfflinePantryRepository(), []);
}

export function useUserPantryQuery() {
  const { user } = useAuth();
  const pantryRepo = usePantryRepository();

  return useQuery({
    queryKey: ['pantry', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      return pantryRepo.listForUser(user.id);
    },
  });
}

export function useSavePantryItemMutation() {
  const { user } = useAuth();
  const pantryRepo = usePantryRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: Omit<UpsertPantryItemInput, 'userId'>) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      return pantryRepo.save({
        ...input,
        userId: user.id,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['pantry', user?.id] });
    },
  });
}

export function useDeletePantryItemMutation() {
  const { user } = useAuth();
  const pantryRepo = usePantryRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (itemId: string) => {
      if (!user) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }
      await pantryRepo.delete(user.id, itemId);
      return itemId;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['pantry', user?.id] });
    },
  });
}

import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

import { Button, type IconName } from './Button';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  description: string;
  actionLabel?: string | undefined;
  onActionPress?: (() => void) | undefined;
  actionIcon?: IconName | undefined;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onActionPress,
  actionIcon,
}: EmptyStateProps) {
  const { theme } = useAppTheme();

  return (
    <View className="items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-8 dark:border-gray-700 dark:bg-gray-800/80">
      <View className="mb-3 h-12 w-12 items-center justify-center rounded-full bg-brand-light dark:bg-green-900/60">
        <Ionicons name={icon} size={24} color={theme.primary} />
      </View>
      <Text className="text-center text-base font-bold text-ink dark:text-white">{title}</Text>
      <Text className="mt-1.5 text-center text-sm leading-5 text-ink-muted dark:text-gray-400">
        {description}
      </Text>
      {actionLabel && onActionPress ? (
        <View className="mt-4">
          <Button
            label={actionLabel}
            icon={actionIcon}
            size="sm"
            variant="primary"
            onPress={onActionPress}
          />
        </View>
      ) : null}
    </View>
  );
}

export interface LoadingStateProps {
  message?: string | undefined;
}

export function LoadingState({ message = 'Chargement en cours...' }: LoadingStateProps) {
  const { theme } = useAppTheme();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      className="items-center justify-center py-10"
    >
      <ActivityIndicator size="large" color={theme.primary} />
      <Text className="mt-3 text-sm text-ink-muted dark:text-gray-400">{message}</Text>
    </View>
  );
}

export interface ErrorStateProps {
  title?: string | undefined;
  message: string;
  onRetry?: (() => void) | undefined;
}

export function ErrorState({
  title = 'Une erreur est survenue',
  message,
  onRetry,
}: ErrorStateProps) {
  const { theme } = useAppTheme();

  return (
    <View
      accessibilityRole="alert"
      className="rounded-2xl border border-red-200 bg-red-50 p-5 dark:border-red-900 dark:bg-red-950/70"
    >
      <View className="flex-row items-center gap-2">
        <Ionicons name="alert-circle-outline" size={22} color={theme.danger} />
        <Text className="flex-1 text-base font-bold text-red-900 dark:text-red-200">{title}</Text>
      </View>
      <Text className="mt-2 text-sm leading-5 text-red-800 dark:text-red-300">{message}</Text>
      {onRetry ? (
        <View className="mt-4 self-start">
          <Button
            label="Réessayer"
            icon="refresh-outline"
            size="sm"
            variant="danger"
            onPress={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}

export interface BannerNoticeProps {
  icon: IconName;
  title: string;
  message: string;
  tone?: 'info' | 'warning' | undefined;
}

export function BannerNotice({ icon, title, message, tone = 'info' }: BannerNoticeProps) {
  const { theme } = useAppTheme();
  const isWarning = tone === 'warning';

  return (
    <View
      className={`rounded-2xl border p-4 ${
        isWarning
          ? 'border-orange-200 bg-accent-light dark:border-orange-900 dark:bg-orange-950/80'
          : 'border-green-200 bg-brand-light dark:border-green-900 dark:bg-green-950/80'
      }`}
    >
      <View className="flex-row items-start gap-3">
        <Ionicons
          name={icon}
          size={20}
          color={isWarning ? theme.accent : theme.primary}
          style={{ marginTop: 2 }}
        />
        <View className="flex-1">
          <Text
            className={`text-sm font-bold ${
              isWarning
                ? 'text-orange-900 dark:text-orange-200'
                : 'text-green-900 dark:text-green-200'
            }`}
          >
            {title}
          </Text>
          <Text
            className={`mt-1 text-xs leading-4 ${
              isWarning
                ? 'text-orange-800 dark:text-orange-300'
                : 'text-green-800 dark:text-green-300'
            }`}
          >
            {message}
          </Text>
        </View>
      </View>
    </View>
  );
}

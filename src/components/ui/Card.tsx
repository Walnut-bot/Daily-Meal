import type { ReactNode } from 'react';
import { Pressable, Text, View, type ViewProps } from 'react-native';

export interface CardProps extends ViewProps {
  children: ReactNode;
}

export function Card({ children, className = '', ...rest }: CardProps) {
  return (
    <View
      className={`rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 ${className}`.trim()}
      {...rest}
    >
      {children}
    </View>
  );
}

export interface SectionHeaderProps {
  title: string;
  subtitle?: string | undefined;
  actionLabel?: string | undefined;
  onActionPress?: (() => void) | undefined;
}

export function SectionHeader({ title, subtitle, actionLabel, onActionPress }: SectionHeaderProps) {
  return (
    <View className="mb-3 flex-row items-center justify-between">
      <View className="flex-1 pr-3">
        <Text className="text-base font-bold text-ink dark:text-white">{title}</Text>
        {subtitle ? (
          <Text className="mt-0.5 text-xs text-ink-muted dark:text-gray-400">{subtitle}</Text>
        ) : null}
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={8}
          onPress={onActionPress}
        >
          <Text className="text-xs font-semibold text-brand dark:text-green-400">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

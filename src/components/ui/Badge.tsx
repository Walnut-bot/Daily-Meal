import { Text, View } from 'react-native';

export type BadgeTone = 'ready' | 'almost' | 'missing' | 'draft' | 'neutral';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone | undefined;
}

const TONE_CONTAINER: Record<BadgeTone, string> = {
  ready: 'bg-brand-light dark:bg-green-900/70',
  almost: 'bg-accent-light dark:bg-orange-900/70',
  missing: 'bg-red-100 dark:bg-red-950',
  draft: 'bg-amber-100 dark:bg-amber-900/70',
  neutral: 'bg-gray-100 dark:bg-gray-700',
};

const TONE_TEXT: Record<BadgeTone, string> = {
  ready: 'text-brand-dark dark:text-green-200',
  almost: 'text-orange-800 dark:text-orange-200',
  missing: 'text-red-800 dark:text-red-200',
  draft: 'text-amber-900 dark:text-amber-200',
  neutral: 'text-ink-muted dark:text-gray-200',
};

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${TONE_CONTAINER[tone]}`}>
      <Text className={`text-xs font-semibold ${TONE_TEXT[tone]}`}>{label}</Text>
    </View>
  );
}

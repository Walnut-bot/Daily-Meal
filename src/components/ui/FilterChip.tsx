import { Pressable, Text } from 'react-native';

export interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

export function FilterChip({ label, selected, onPress }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-[36px] items-center justify-center rounded-full border px-3.5 py-1.5 ${
        selected
          ? 'border-brand bg-brand dark:border-green-500 dark:bg-green-600'
          : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'
      }`}
    >
      <Text
        className={`text-xs font-semibold ${
          selected ? 'text-white' : 'text-ink-muted dark:text-gray-300'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Pressable, TextInput, View } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

export interface SearchBarProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel?: string | undefined;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
}: SearchBarProps) {
  const { theme } = useAppTheme();

  return (
    <View className="min-h-[46px] flex-row items-center rounded-xl border border-gray-200 bg-white px-3.5 dark:border-gray-700 dark:bg-gray-800">
      <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        accessibilityRole="search"
        accessibilityLabel={accessibilityLabel ?? placeholder}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        className="ml-2.5 flex-1 py-2.5 text-sm text-ink dark:text-white"
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Effacer la recherche"
          hitSlop={10}
          onPress={() => onChangeText('')}
          className="p-1"
        >
          <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

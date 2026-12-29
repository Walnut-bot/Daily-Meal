import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

export interface TextFieldProps extends ComponentProps<typeof TextInput> {
  label: string;
  error?: string | undefined;
  helperText?: string | undefined;
  isPassword?: boolean | undefined;
  requiredMark?: boolean | undefined;
}

export function TextField({
  label,
  error,
  helperText,
  isPassword = false,
  requiredMark = false,
  ...inputProps
}: TextFieldProps) {
  const { theme } = useAppTheme();
  const [isPasswordHidden, setIsPasswordHidden] = useState(isPassword);

  const hasError = Boolean(error);

  return (
    <View className="mb-4">
      <Text className="mb-1.5 text-sm font-medium text-ink dark:text-gray-200">
        {label}
        {requiredMark ? <Text className="text-red-500"> *</Text> : null}
      </Text>

      <View
        className={`min-h-[48px] flex-row items-center rounded-xl border bg-white px-3.5 dark:bg-gray-800 ${
          hasError ? 'border-red-500 dark:border-red-400' : 'border-gray-300 dark:border-gray-600'
        }`}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.textSecondary}
          secureTextEntry={isPassword ? isPasswordHidden : false}
          className="flex-1 py-3 text-base text-ink dark:text-white"
          {...inputProps}
        />

        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isPasswordHidden ? 'Afficher le mot de passe' : 'Masquer le mot de passe'
            }
            hitSlop={10}
            onPress={() => setIsPasswordHidden((prev) => !prev)}
            className="ml-2 p-1"
          >
            <Ionicons
              name={isPasswordHidden ? 'eye-outline' : 'eye-off-outline'}
              size={20}
              color={theme.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-1 text-xs text-red-600 dark:text-red-400"
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text className="mt-1 text-xs text-ink-muted dark:text-gray-400">{helperText}</Text>
      ) : null}
    </View>
  );
}

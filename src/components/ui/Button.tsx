import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type IconName = ComponentProps<typeof Ionicons>['name'];

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  icon?: IconName | undefined;
  isLoading?: boolean | undefined;
  disabled?: boolean | undefined;
  fullWidth?: boolean | undefined;
  accessibilityHint?: string | undefined;
}

const VARIANT_CONTAINER: Record<ButtonVariant, string> = {
  primary: 'bg-brand active:bg-brand-dark',
  accent: 'bg-accent active:opacity-90',
  secondary: 'bg-brand-light dark:bg-green-900/60 active:opacity-85',
  outline:
    'border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800 active:bg-gray-100 dark:active:bg-gray-700',
  ghost: 'bg-transparent active:bg-gray-200/60 dark:active:bg-gray-800',
  danger: 'bg-red-600 active:bg-red-700',
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  primary: 'text-white',
  accent: 'text-white',
  secondary: 'text-brand-dark dark:text-green-200',
  outline: 'text-ink dark:text-gray-100',
  ghost: 'text-brand dark:text-green-400',
  danger: 'text-white',
};

const VARIANT_ICON_COLOR: Record<ButtonVariant, string> = {
  primary: '#FFFFFF',
  accent: '#FFFFFF',
  secondary: '#15803D',
  outline: '#1F2937',
  ghost: '#16A34A',
  danger: '#FFFFFF',
};

const SIZE_CONTAINER: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] rounded-xl px-3.5 py-2',
  md: 'min-h-[46px] rounded-xl px-4 py-3',
  lg: 'min-h-[52px] rounded-2xl px-5 py-3.5',
};

const SIZE_TEXT: Record<ButtonSize, string> = {
  sm: 'text-xs font-semibold',
  md: 'text-sm font-semibold',
  lg: 'text-base font-bold',
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  isLoading = false,
  disabled = false,
  fullWidth = false,
  accessibilityHint,
}: ButtonProps) {
  const isDisabled = disabled || isLoading;
  const iconColor = VARIANT_ICON_COLOR[variant];
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 20 : 18;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(accessibilityHint ? { accessibilityHint } : {})}
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`flex-row items-center justify-center ${SIZE_CONTAINER[size]} ${VARIANT_CONTAINER[variant]} ${fullWidth ? 'w-full' : ''} ${isDisabled ? 'opacity-50' : ''}`.trim()}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={iconColor} />
      ) : (
        <View className="flex-row items-center gap-2">
          {icon ? <Ionicons name={icon} size={iconSize} color={iconColor} /> : null}
          <Text className={`${SIZE_TEXT[size]} ${VARIANT_TEXT[variant]}`}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

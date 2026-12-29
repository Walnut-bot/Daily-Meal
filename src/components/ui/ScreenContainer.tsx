import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export interface ScreenContainerProps extends ViewProps {
  children: ReactNode;
  scrollable?: boolean | undefined;
  withKeyboardAvoiding?: boolean | undefined;
  useSafeAreaTop?: boolean | undefined;
  contentClassName?: string | undefined;
}

export function ScreenContainer({
  children,
  scrollable = true,
  withKeyboardAvoiding = false,
  useSafeAreaTop = false,
  contentClassName = '',
  className = '',
  ...rest
}: ScreenContainerProps) {
  const body = scrollable ? (
    <ScrollView
      className="flex-1"
      contentContainerClassName={`px-4 py-5 pb-10 ${contentClassName}`.trim()}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View className={`flex-1 px-4 py-5 ${contentClassName}`.trim()}>{children}</View>
  );

  const wrappedBody = withKeyboardAvoiding ? (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1"
    >
      {body}
    </KeyboardAvoidingView>
  ) : (
    body
  );

  if (useSafeAreaTop) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        className={`flex-1 bg-gray-50 dark:bg-gray-900 ${className}`.trim()}
        {...rest}
      >
        {wrappedBody}
      </SafeAreaView>
    );
  }

  return (
    <View className={`flex-1 bg-gray-50 dark:bg-gray-900 ${className}`.trim()} {...rest}>
      {wrappedBody}
    </View>
  );
}

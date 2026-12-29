import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

export default function TabsLayout() {
  const router = useRouter();
  const { theme } = useAppTheme();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          minHeight: 58,
          paddingBottom: 6,
          paddingTop: 4,
        },
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        headerRight: () => (
          <View className="mr-3 flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ouvrir mon profil"
              hitSlop={8}
              onPress={() => router.push('/profile')}
              className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
            >
              <Ionicons name="person-outline" size={18} color={theme.textPrimary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ouvrir les paramètres"
              hitSlop={8}
              onPress={() => router.push('/settings')}
              className="h-9 w-9 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-700"
            >
              <Ionicons name="settings-outline" size={18} color={theme.textPrimary} />
            </Pressable>
          </View>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Accueil',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="home-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="recipes"
        options={{
          title: 'Mes recettes',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="book-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="pantry"
        options={{
          title: 'Mon stock',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cube-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="planning"
        options={{
          title: 'Planning',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="calendar-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="shopping"
        options={{
          title: 'Courses',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cart-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.textSecondary}
            />
          ),
        }}
      />
    </Tabs>
  );
}

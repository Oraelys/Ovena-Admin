/**
 * app/ops/tags/_layout.tsx
 *
 * Stack for the food classification section (Ops → Food Classification).
 */

import { Stack } from 'expo-router';

import { useTheme } from '@/context/ThemeContext';

export default function TagsLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}

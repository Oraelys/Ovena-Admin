/**
 * app/users/enforcement/_layout.tsx
 *
 * Stack for the enforcement section (Users hub → 05). The provider lives
 * here, so the four lists start loading the moment the admin enters the
 * section and are shared by the hub and all four sub-screens.
 */

import { Stack } from 'expo-router';

import { useTheme } from '@/context/ThemeContext';
import { EnforcementProvider } from '@/context/EnforcementContext';

export default function EnforcementLayout() {
  const { colors } = useTheme();

  return (
    <EnforcementProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </EnforcementProvider>
  );
}

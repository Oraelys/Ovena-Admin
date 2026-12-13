/**
 * hooks/useSheetAnimation.ts
 *
 * Slide-up enter + slide-down exit for bottom-sheet modals.
 *
 * `<Modal visible={false}>` unmounts instantly, which kills any exit
 * animation. This hook keeps the Modal mounted (`mounted`) until the exit
 * animation has finished, then lets it unmount.
 *
 *   const { mounted, translateY, backdropOp } = useSheetAnimation(visible);
 *   <Modal visible={mounted} transparent animationType="none"> ...
 */

import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions } from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;

export function useSheetAnimation(visible: boolean) {
  const [mounted, setMounted] = useState(visible);
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const backdropOp = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }),
        Animated.timing(backdropOp, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: SCREEN_HEIGHT, duration: 240, useNativeDriver: true }),
        Animated.timing(backdropOp, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible]);

  return { mounted, translateY, backdropOp };
}
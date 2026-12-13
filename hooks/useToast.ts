/**
 * hooks/useToast.ts
 *
 * Tiny state helper for the existing <Toast> in components/support/Toast —
 * it removes the visible / message / variant boilerplate that
 * app/(tabs)/support.tsx wires by hand.
 *
 *   const { show, toastProps } = useToast();
 *   show('Notification sent', 'success');
 *   ...
 *   <Toast {...toastProps} />        // render once, inside the screen
 *
 * `toastProps` matches the props support.tsx already passes (visible,
 * message, icon, variant, onHide), so nothing about Toast itself changes.
 *
 * If show() is called while a toast is still on screen, it is hidden for a
 * moment first so the new message restarts the animation / timer instead of
 * silently swapping text on a toast that's about to disappear.
 */

import { useCallback, useRef, useState } from 'react';

export type ToastVariant = 'success' | 'error';

interface ToastState {
  visible: boolean;
  message: string;
  variant: ToastVariant;
}

export function useToast() {
  const [state, setState] = useState<ToastState>({ visible: false, message: '', variant: 'success' });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((message: string, variant: ToastVariant = 'success') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setState({ visible: false, message, variant }); // reset so a visible toast restarts
    timerRef.current = setTimeout(() => {
      setState({ visible: true, message, variant });
    }, 60);
  }, []);

  const hide = useCallback(() => {
    setState((prev) => ({ ...prev, visible: false }));
  }, []);

  const toastProps = {
    visible: state.visible,
    message: state.message,
    icon: (state.variant === 'success' ? 'checkmark-circle' : 'alert-circle') as 'checkmark-circle' | 'alert-circle',
    variant: state.variant,
    onHide: hide,
  };

  return { show, hide, toastProps };
}
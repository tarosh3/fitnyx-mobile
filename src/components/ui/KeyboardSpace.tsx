import React from 'react';
import { KeyboardAvoidingView, Platform, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardHeight } from '@/src/hooks/useKeyboardHeight';

/**
 * A full-height screen that shrinks for the keyboard. Use it instead of
 * KeyboardAvoidingView: on Android (edge-to-edge) the "keyboard hidden" event
 * reports the screen without its system bars, so that one kept a blank strip
 * (~80 dp) at the bottom after the keyboard closed.
 */
export function KeyboardSpace({ style, ...props }: ViewProps) {
  if (Platform.OS === 'ios') return <KeyboardAvoidingView behavior="padding" style={style} {...props} />;
  return <AndroidSpace style={style} {...props} />;
}

function AndroidSpace({ style, ...props }: ViewProps) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  // The reported height leaves out the navigation bar.
  return <View style={[style, { paddingBottom: keyboard ? keyboard + insets.bottom : 0 }]} {...props} />;
}

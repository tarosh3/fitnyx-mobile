import type { RefObject } from 'react';
import { Keyboard, Platform, type ScrollView, StatusBar, type TextInput, type View } from 'react-native';

/**
 * Scroll a focused field above the keyboard. Edge-to-edge Android never resizes the window, so a form
 * inside a page's scroll view (the Roam page, the workout summary) stays hidden behind the keyboard otherwise.
 */
export function revealAboveKeyboard(scroll: RefObject<ScrollView | null> | undefined, input: TextInput | null) {
  if (!scroll?.current || !input) return;
  // RN's helper assumes the scroll view starts at the top of the screen; add where it really starts (below a
  // header). The keyboard reports screen coordinates, but Android's measureInWindow leaves out the status bar
  // (51.8 pt on a Pixel 7), so add it back. Run after the scroll view has read the keyboard from the same event.
  const statusBar = Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
  const reveal = () => setTimeout(() => {
    const view = scroll.current;
    if (!view) return;
    // The ref is the native host view at runtime, but ScrollView's type leaves measureInWindow out.
    (view as unknown as Pick<View, 'measureInWindow'>).measureInWindow((_x, top) =>
      view.scrollResponderScrollNativeHandleToKeyboard(input, 24 + Math.max(0, top + statusBar), true));
  }, 0);
  if (Keyboard.isVisible()) {
    reveal();
    return;
  }
  const sub = Keyboard.addListener('keyboardDidShow', () => {
    sub.remove();
    reveal();
  });
  setTimeout(() => sub.remove(), 2000);
}

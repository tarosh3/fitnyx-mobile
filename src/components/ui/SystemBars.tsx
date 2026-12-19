import * as NavigationBar from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** Colour of the clock and of Android's 3 navigation buttons: light on a dark screen, dark on a light one. */
type Style = 'light' | 'dark';

// The last one mounted wins, as with StatusBar; a screen that closes hands back to the one below.
const stack: { style: Style }[] = [];
const apply = () => {
  const top = stack[stack.length - 1];
  if (Platform.OS === 'android' && top) NavigationBar.setButtonStyleAsync(top.style).catch(() => undefined);
};

/** Use instead of StatusBar, which leaves Android's navigation buttons in the phone's own light/dark colour. */
export function SystemBars({ style }: { style: Style }) {
  const entry = useRef({ style }).current;
  useEffect(() => {
    stack.push(entry);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      apply();
    };
  }, [entry]);
  useEffect(() => {
    entry.style = style;
    apply();
  }, [entry, style]);
  return <StatusBar style={style} translucent />;
}

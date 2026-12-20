import { ChevronLeft } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, type } from '@/src/styles/tokens';
import { dateFromKey, type DayStatus } from '../model';

export interface StripDay {
  date: string;
  status: DayStatus;
}

const STATUS_TEXT: Record<DayStatus, string> = { hit: 'on target', over: 'over goal', under: 'under goal', none: 'nothing logged' };

const GAP = 2;

/** The last days, a week at a time across; each shows whether it landed on target. `onOlder` adds earlier weeks on the left. */
export function WeekStrip({ days, selected, today, onSelect, onOlder }: {
  days: StripDay[]; selected: string; today: string; onSelect: (date: string) => void; onOlder?: () => void;
}) {
  const c = useThemeColors();
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const cell = width ? Math.max(44, (width - GAP * 6) / 7) : 44;
  // Opens on this week; after "Earlier", on the week before it.
  const shown = useRef(days.length);
  useEffect(() => {
    if (!width) return;
    const weeks = Math.max(0, Math.round((days.length - 7) / 7) - (days.length > shown.current ? 1 : 0));
    shown.current = days.length;
    const x = weeks * 7 * (cell + GAP);
    const id = setTimeout(() => scroll.current?.scrollTo({ x, animated: false }), 0);
    return () => clearTimeout(id);
  }, [width, days.length]);
  return (
    // A set height: left to itself, Android sometimes gave this horizontal list half of it.
    <View style={[styles.wrap, { height: 48 + Math.ceil(30 * Math.max(1, fontScale)) }]}>
    {onOlder ? (
      <Pressable testID="diet-older" onPress={onOlder} accessibilityRole="button" accessibilityLabel="Earlier weeks" hitSlop={8} style={styles.older}>
        <ChevronLeft size={20} color={c.mutedText} />
      </Pressable>
    ) : null}
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.row}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {days.map(({ date, status }) => {
        const d = dateFromKey(date);
        const on = date === selected;
        const isToday = date === today;
        const dot = status === 'hit' ? c.primary : status === 'over' ? c.diet.over : status === 'under' ? c.mutedText : 'transparent';
        const dotColor = on && status !== 'none' ? c.primaryText : dot;
        return (
          <Pressable key={date} onPress={() => onSelect(date)} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={`${isToday ? 'Today, ' : ''}${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, ${isToday ? 'in progress' : STATUS_TEXT[status]}`}
            style={({ pressed }) => [styles.day, { width: cell }, { backgroundColor: on ? c.primary : 'transparent', borderColor: 'transparent' }, pressed && { opacity: 0.8 }]}>
            <Text style={[styles.dow, { color: on ? c.primaryText : c.mutedText }]}>{isToday ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' })}</Text>
            <Text style={[styles.date, { color: on ? c.primaryText : c.text }]}>{d.getDate()}</Text>
            <View style={[styles.dot, isToday
              ? { borderWidth: 1.5, borderColor: on ? c.primaryText : c.primary }
              : { backgroundColor: dotColor }]} />
          </Pressable>
        );
      })}
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center' },
  older: { width: 28, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  strip: { flex: 1, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: GAP },
  day: { borderRadius: radii.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dow: { fontFamily: type.weight.medium, fontSize: 11 },
  date: { fontFamily: type.weight.bold, fontSize: 17 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 3 },
});

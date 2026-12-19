import { type } from '@/src/styles/tokens';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ageOn, clampDay, daysInMonth, formatDob, MAX_AGE, MIN_AGE, parseDob } from '@/src/features/onboarding/dob';
import { OnboardingStepProps } from '@/src/features/onboarding/types';
import { StepScaffold } from '@/src/features/onboarding/steps/StepScaffold';
import { useThemeColors } from '@/src/hooks/useThemeColors';

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const ITEM_HEIGHT = 48;
// Below this window height five rows don't fit between the title and the button.
const SHORT_WINDOW = 760;
const SETTLE_MS = 100;

interface WheelPickerProps {
  items: { label: string; value: number }[];
  selectedValue: number;
  onValueChange: (value: number) => void;
  palette: ReturnType<typeof useThemeColors>;
  /** Rows shown at once (odd, so one is in the middle). */
  rows: number;
  testID: string;
}

const WheelPicker = memo(function WheelPicker({ items, selectedValue, onValueChange, palette, rows, testID }: WheelPickerProps) {
  const scrollRef = useRef<ScrollView>(null);
  const selectedIndex = Math.max(0, items.findIndex((item) => item.value === selectedValue));
  // The row under the highlight right now; it becomes the value once the wheel rests.
  // (Not while it spins: passing February would cut a chosen 31 down to 28.)
  const [shown, setShown] = useState(selectedIndex);
  const shownIndex = useRef(selectedIndex);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  // Read once: a changing contentOffset would scroll the wheel under the finger.
  const initialOffset = useRef({ x: 0, y: selectedIndex * ITEM_HEIGHT }).current;

  // Rest is judged by the scroll events stopping: iOS sends no momentum event when
  // the finger lets go exactly on a row.
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const index = Math.max(0, Math.min(Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT), items.length - 1));
      shownIndex.current = index;
      setShown(index);
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => onValueChange(items[index].value), SETTLE_MS);
    },
    [items, onValueChange],
  );

  // The value changed from outside (31 became 28 when the month changed).
  useEffect(() => {
    if (selectedIndex === shownIndex.current) return;
    if (settle.current) clearTimeout(settle.current);
    shownIndex.current = selectedIndex;
    setShown(selectedIndex);
    scrollRef.current?.scrollTo({ y: selectedIndex * ITEM_HEIGHT, animated: false });
  }, [selectedIndex]);

  // Padding so first/last items can be centered
  const topPad = (rows - 1) / 2 * ITEM_HEIGHT;

  return (
    <View style={[wheelStyles.container, { height: ITEM_HEIGHT * rows }]}>
      {/* Selection highlight */}
      <View
        style={[
          wheelStyles.highlight,
          {
            top: topPad,
            backgroundColor: palette.primary + '18',
            borderColor: palette.primary + '40',
          },
        ]}
        pointerEvents="none"
      />

      <ScrollView
        ref={scrollRef}
        testID={testID}
        // The step itself scrolls on a short screen. Without this Android gives
        // that outer scroll every swipe and the wheel can't move (2026-12-19).
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        contentOffset={initialOffset}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingVertical: topPad }}
      >
        {items.map((item, index) => (
          <View key={item.value} style={wheelStyles.item}>
            <Text
              style={[
                wheelStyles.itemText,
                {
                  color: index === shown ? palette.text : palette.mutedText,
                  fontWeight: index === shown ? '700' : '400',
                  fontSize: index === shown ? 20 : 16,
                },
              ]}
            >
              {item.label}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* Dims the rows above and below the selected one */}
      <View style={[wheelStyles.fadeTop, { backgroundColor: palette.card, height: topPad - ITEM_HEIGHT }]} pointerEvents="none" />
      <View style={[wheelStyles.fadeBottom, { backgroundColor: palette.card, height: topPad - ITEM_HEIGHT }]} pointerEvents="none" />
    </View>
  );
});

const wheelStyles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
  },
  highlight: {
    borderRadius: 12,
    borderWidth: 1,
    height: ITEM_HEIGHT,
    left: 4,
    position: 'absolute',
    right: 4,
    zIndex: 1,
  },
  item: {
    alignItems: 'center',
    height: ITEM_HEIGHT,
    justifyContent: 'center',
  },
  itemText: {
    textAlign: 'center',
  },
  fadeTop: {
    left: 0,
    opacity: 0.7,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 2,
  },
  fadeBottom: {
    bottom: 0,
    left: 0,
    opacity: 0.7,
    position: 'absolute',
    right: 0,
    zIndex: 2,
  },
});

export function DOBStep({ data, onNext, saving }: OnboardingStepProps) {
  const palette = useThemeColors();
  const today = new Date();
  const currentYear = today.getFullYear();

  const rows = useWindowDimensions().height < SHORT_WINDOW ? 3 : 5;

  const [dob, setDob] = useState(() => parseDob(data?.dob) ?? { day: 1, month: 0, year: currentYear - 25 });
  const { day, month, year } = dob;
  const setDay = useCallback((value: number) => setDob((d) => ({ ...d, day: value })), []);
  const setMonth = useCallback((value: number) => setDob((d) => clampDay({ ...d, month: value })), []);
  const setYear = useCallback((value: number) => setDob((d) => clampDay({ ...d, year: value })), []);
  const [error, setError] = useState('');

  const yearItems = useMemo(() => {
    const result: { label: string; value: number }[] = [];
    for (let y = currentYear - MIN_AGE; y >= currentYear - MAX_AGE; y -= 1) {
      result.push({ label: `${y}`, value: y });
    }
    return result;
  }, [currentYear]);

  const monthItems = useMemo(
    () => MONTHS.map((label, index) => ({ label, value: index })),
    [],
  );

  const dayCount = daysInMonth(year, month);

  const dayItems = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => ({ label: `${i + 1}`, value: i + 1 })),
    [dayCount],
  );

  const handleSubmit = () => {
    if (age < MIN_AGE) {
      setError(`You must be at least ${MIN_AGE} years old`);
      return;
    }

    setError('');
    onNext({ dob: formatDob(dob) });
  };

  const age = ageOn(dob, today);

  return (
    <StepScaffold
      title="When were you born?"
      subtitle="This helps us personalize your workouts based on your age."
      onContinue={handleSubmit}
      saving={saving}
      error={error}
      hasWheels
    >
      <View style={styles.pickerRow}>
        <View style={[styles.column, { borderColor: palette.border, backgroundColor: palette.card }]}>
          <Text style={[styles.columnLabel, { color: palette.mutedText }]}>DAY</Text>
          <WheelPicker items={dayItems} selectedValue={day} onValueChange={setDay} palette={palette} rows={rows} testID="dob-day" />
        </View>

        <View style={[styles.column, { borderColor: palette.border, backgroundColor: palette.card }]}>
          <Text style={[styles.columnLabel, { color: palette.mutedText }]}>MONTH</Text>
          <WheelPicker items={monthItems} selectedValue={month} onValueChange={setMonth} palette={palette} rows={rows} testID="dob-month" />
        </View>

        <View style={[styles.column, { borderColor: palette.border, backgroundColor: palette.card }]}>
          <Text style={[styles.columnLabel, { color: palette.mutedText }]}>YEAR</Text>
          <WheelPicker items={yearItems} selectedValue={year} onValueChange={setYear} palette={palette} rows={rows} testID="dob-year" />
        </View>
      </View>

      <View style={[styles.ageBadge, { backgroundColor: palette.primary + '15', borderColor: palette.primary + '30' }]}>
        <Text style={[styles.ageText, { color: palette.mutedText }]}>
          You are <Text style={{ color: palette.accent, fontWeight: '800' }}>{age}</Text> years old
        </Text>
      </View>
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  pickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
    paddingTop: 10,
  },
  columnLabel: {
    fontSize: type.size.micro,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  ageBadge: {
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  ageText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});

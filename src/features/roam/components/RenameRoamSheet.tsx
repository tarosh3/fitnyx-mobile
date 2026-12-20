import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { type } from '@/src/styles/tokens';

import { Button } from '@/src/components/ui/Button';
import { MAX_ACTIVITY_NAME } from '@/src/features/roam/activityName';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';

interface Props {
  visible: boolean;
  /** Current name ('' when the Roam uses its default title). */
  initialName: string;
  /** What a blank name shows, e.g. "Morning Stride". */
  defaultName: string;
  saving: boolean;
  error: string | null;
  onSave: (name: string) => void;
  onCancel: () => void;
}

/** Bottom sheet to rename a saved Roam. Blank = back to the default title. */
export function RenameRoamSheet({ visible, initialName, defaultName, saving, error, onSave, onCancel }: Props) {
  const c = useThemeColors();
  const [name, setName] = useState(initialName);
  useEffect(() => {
    if (visible) setName(initialName);
  }, [visible, initialName]);

  return (
    <Sheet
      visible={visible}
      title="Name this Roam"
      onClose={onCancel}
      footer={
        <View style={styles.actions}>
          <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={saving} style={styles.action} />
          <Button title="Save" onPress={() => onSave(name)} loading={saving} style={styles.action} />
        </View>
      }
    >
      <View style={styles.body}>
        <TextInput
          testID="roam-rename-input"
          accessibilityLabel="Roam name"
          value={name}
          onChangeText={setName}
          placeholder={defaultName}
          placeholderTextColor={c.mutedText}
          maxLength={MAX_ACTIVITY_NAME}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={() => onSave(name)}
          editable={!saving}
          selectionColor={c.primary}
          style={[styles.input, { color: c.text, backgroundColor: c.surface, borderColor: c.border }]}
        />
        <Text style={[styles.hint, { color: error ? c.destructive : c.mutedText }]}>
          {error ?? `Leave it blank to use "${defaultName}".`}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 12 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, fontFamily: type.weight.semibold },
  hint: { fontSize: 12 },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1 },
});

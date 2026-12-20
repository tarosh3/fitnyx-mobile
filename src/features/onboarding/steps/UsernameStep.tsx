import { BrandLoader } from '@/src/components/ui/BrandLoader';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AtSign, Check, X } from 'lucide-react-native';

import { Input } from '@/src/components/ui/Input';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { checkAndLockUsername, CheckAndLockResponse, getUsernameSuggestions } from '@/src/lib/api/username';
import { USERNAME_HINT, usernameProblem } from '@/src/features/profile/usernameRules';
import { useAuth } from '@/src/providers/AuthProvider';
import { OnboardingStepProps } from '@/src/features/onboarding/types';
import { StepScaffold } from '@/src/features/onboarding/steps/StepScaffold';

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export function UsernameStep({ data, onNext, saving }: OnboardingStepProps) {
  const palette = useThemeColors();

  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const { userProfile } = useAuth();
  const [firstName, setFirstName] = useState(userProfile?.first_name ?? '');
  const [resolving, setResolving] = useState(true);

  const previousUsernameRef = useRef('');
  const debouncedUsername = useDebounce(username, 300);

  // On mount, resolve an available username before showing the form
  useEffect(() => {
    let cancelled = false;
    const resolve = async () => {
      const initial = data?.username?.toLowerCase();
      if (!initial) {
        setResolving(false);
        return;
      }

      try {
        const response = await checkAndLockUsername(initial, '');
        if (cancelled) return;

        if (response.available) {
          // Backend username is available — use it directly
          setUsername(initial);
          setResolving(false);
          return;
        }

        // Username is taken — fetch suggestions and auto-pick the first one
        const suggestionsResp = await getUsernameSuggestions(initial);
        if (cancelled) return;

        if (suggestionsResp.suggestions?.length) {
          setUsername(suggestionsResp.suggestions[0]);
        } else {
          // Fallback: show the original so user can manually change
          setUsername(initial);
        }
      } catch {
        if (!cancelled) setUsername(initial);
      } finally {
        if (!cancelled) setResolving(false);
      }
    };
    resolve();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // Don't run debounced checks until initial resolution is done
    if (resolving) return;

    if (!debouncedUsername) {
      setStatus('idle');
      setError('');
      setSuggestions([]);
      return;
    }

    const problem = usernameProblem(debouncedUsername);
    if (problem) {
      setStatus('invalid');
      setError(problem);
      setSuggestions([]);
      return;
    }

    const checkUsername = async () => {
      setStatus('checking');
      setError('');

      try {
        const response: CheckAndLockResponse = await checkAndLockUsername(
          debouncedUsername.toLowerCase(),
          previousUsernameRef.current
        );

        if (response.error) {
          setStatus('invalid');
          setError(response.error);
          return;
        }

        if (response.available) {
          setStatus('available');
          previousUsernameRef.current = debouncedUsername.toLowerCase();
          setSuggestions([]);
        } else {
          setStatus('taken');
          setSuggestions(response.suggestions || []);
        }
      } catch {
        setStatus('invalid');
        setError('Couldn’t check this name. Check your connection, then change a letter to try again.');
      }
    };

    checkUsername();
  }, [debouncedUsername, resolving]);

  // The server holds the name while its cache is up; when it isn't, `locked` is false
  // though the name is free, and saving checks it again anyway. Waiting for the hold
  // kept Continue off with no reason shown (2026-12-20).
  const canContinue = status === 'available' && debouncedUsername === username && !saving;

  const indicator = (() => {
    if (resolving || status === 'checking') return <BrandLoader size="small" color={palette.mutedText} />;
    if (status === 'available') return <Check size={18} color={palette.success} />;
    if (status === 'taken' || status === 'invalid') return <X size={18} color={palette.destructive} />;
    return null;
  })();

  // While a suggestion is being found the same form shows with the field
  // waiting — a separate full-screen loader here flashed a different screen
  // before the form (reported 2026-11-01).
  return (
    <StepScaffold
      title="Choose your username"
      subtitle="This is how others will find you on FitNyx."
      onContinue={() => onNext({ username: username.toLowerCase(), ...(firstName.trim() ? { first_name: firstName.trim() } : null) })}
      saving={saving}
      disabled={!canContinue}
    >
      <View style={styles.inputWrap}>
        <View style={styles.leftIcon}>
          <AtSign size={18} color={palette.mutedText} />
        </View>
        <Input
          value={username}
          onChangeText={(value) => setUsername(value.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={30}
          editable={!resolving}
          placeholder={resolving ? 'Finding a username for you…' : 'username'}
          style={styles.input}
        />
        <View style={styles.rightIndicator}>{indicator}</View>
      </View>

      {status === 'available' ? (
        <Text style={[styles.msg, { color: palette.success }]}>✓ @{username} is yours</Text>
      ) : null}
      {/* Right under the box: the rules used to sit below the keyboard. */}
      {status === 'invalid' ? <Text accessibilityLiveRegion="polite" style={[styles.msg, { color: palette.destructive }]}>{error}</Text> : null}
      {status === 'idle' || status === 'checking' ? <Text style={[styles.msg, { color: palette.mutedText }]}>{USERNAME_HINT}</Text> : null}
      {status === 'taken' ? <Text style={[styles.msg, { color: palette.destructive }]}>✗ @{username} is already taken</Text> : null}

      {suggestions.length ? (
        <View style={styles.suggestions}>
          <Text style={[styles.suggestionLabel, { color: palette.mutedText }]}>Try one of these:</Text>
          <View style={styles.suggestionChips}>
            {suggestions.map((suggestion) => (
              <Pressable
                key={suggestion}
                onPress={() => setUsername(suggestion)}
                style={[styles.suggestionChip, { borderColor: palette.border, backgroundColor: palette.card }]}
              >
                <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600' }}>@{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.nameWrap}>
        <Text style={[styles.nameLabel, { color: palette.text }]}>What should we call you? <Text style={{ color: palette.mutedText }}>(optional)</Text></Text>
        <Input
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          maxLength={40}
          placeholder="First name"
          accessibilityLabel="First name, optional"
        />
      </View>
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  inputWrap: {
    justifyContent: 'center',
    position: 'relative',
  },
  leftIcon: {
    left: 14,
    position: 'absolute',
    zIndex: 2,
  },
  input: {
    paddingLeft: 40,
    paddingRight: 38,
  },
  rightIndicator: {
    position: 'absolute',
    right: 12,
  },
  msg: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
  },
  suggestions: {
    marginTop: 6,
  },
  suggestionLabel: {
    fontSize: 12,
    marginBottom: 8,
  },
  suggestionChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  suggestionChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  nameWrap: { gap: 8, marginTop: 14 },
  nameLabel: { fontSize: 14, fontWeight: '600' },
});

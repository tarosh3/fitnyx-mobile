/** The server's username rules (internal/service/username_service.go), for onboarding and Edit Profile alike. */
export const USERNAME_HINT = '3–30 letters, numbers, dots or underscores';

/** What is wrong with a name, in words; null when it is fine (or empty). */
export function usernameProblem(value: string): string | null {
  if (!value) return null;
  if (value.length < 3) return 'Use at least 3 characters';
  if (value.length > 30) return 'Use at most 30 characters';
  if (!/^[a-z0-9._]+$/i.test(value)) return 'Use only letters, numbers, dots and underscores';
  if (value.startsWith('.')) return 'It can’t start with a dot';
  if (value.endsWith('.')) return 'It can’t end with a dot';
  if (value.includes('..')) return 'It can’t have two dots in a row';
  return null;
}

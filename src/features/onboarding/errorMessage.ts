/** What to tell the user when an onboarding answer couldn't be saved. */
export function onboardingErrorMessage(error: unknown): string {
  const { status, message } = (error ?? {}) as { status?: number; message?: string };
  if (!status) return 'Couldn’t reach the server. Check your connection and tap Continue again.';
  if (status >= 500 || status === 429 || status === 401) return 'The server is busy. Wait a moment and tap Continue again.';
  return message || 'That didn’t save. Please try again.';
}

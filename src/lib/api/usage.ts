import { fetchWithAuth } from '@/src/lib/api';

/** POST /usage: how often each feature was opened since the last report. Mirrors backend internal/handlers/usage_handler.go. */
export async function reportUsage(counts: Record<string, number>): Promise<void> {
  await fetchWithAuth('/usage', { method: 'POST', body: JSON.stringify({ counts }) });
}

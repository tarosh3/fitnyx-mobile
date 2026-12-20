import { fetchWithAuth } from '@/src/lib/api';

// Mirrors backend internal/handlers/backup_handler.go.

/** Phone-only data as it is stored on the phone: storage key → raw value. */
export type BackupData = Record<string, string>;

export async function getBackup(): Promise<BackupData | null> {
  const res: { data: BackupData | null } = await fetchWithAuth('/me/backup');
  return res.data;
}

export async function putBackup(data: BackupData): Promise<void> {
  await fetchWithAuth('/me/backup', { method: 'PUT', body: JSON.stringify({ data }) });
}

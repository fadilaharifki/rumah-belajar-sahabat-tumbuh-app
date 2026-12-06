import type { PresensiItem } from '@/hooks/queries/usePresensiQueries';

export function isSessionLogLocked({ status, session_log }: PresensiItem) {
  return status === 'Valid' || status === 'ManualVerified' || session_log?.approval_status === 'Valid';
}

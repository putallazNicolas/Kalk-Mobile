import { fetchedLabel } from '../../lib/coach/inviteFormat';
import { AuthNotice } from '../account/AuthNotice';

/**
 * «Sin señal» on a coach screen (design/S12, V3-PLAN §7): what is below is the last thing we
 * downloaded, with when, and a retry. Never shown for current data.
 */
export function SignalNotice({
  fetchedAt,
  onRetry,
  nowMs,
}: {
  fetchedAt: string;
  onRetry: () => void;
  nowMs: number;
}) {
  return (
    <AuthNotice
      text={`Sin señal. Esto es lo último que bajamos, ${fetchedLabel(fetchedAt, nowMs)}.`}
      actionLabel="Reintentar"
      onAction={onRetry}
    />
  );
}

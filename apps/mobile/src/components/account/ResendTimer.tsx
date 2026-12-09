import { Pressable } from 'react-native';

import { formatCountdown } from '../../lib/account/codeFeedback';
import { useNow } from '../../lib/useNow';
import { Text } from '../Text';

interface ResendTimerProps {
  /** When the wait ends (ms); null = ready now. */
  endsAt: number | null;
  onResend: () => void;
  /** Label once ready: "Reenviar código" or, for an expired code, "Mandar uno nuevo". */
  readyLabel?: string;
}

/** ResendTimer (design/S11): «Reenviar en 0:42» in grey, then «Reenviar código» in white. */
export function ResendTimer({
  endsAt,
  onResend,
  readyLabel = 'Reenviar código',
}: ResendTimerProps) {
  const now = useNow(250);
  const left = endsAt === null ? 0 : (endsAt - now) / 1000;
  if (left > 0) {
    return (
      <Text variant="authResend" color="textTertiary">
        {`Reenviar en ${formatCountdown(left)}`}
      </Text>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={readyLabel}
      onPress={onResend}
      hitSlop={8}
    >
      <Text variant="authResend">{readyLabel}</Text>
    </Pressable>
  );
}

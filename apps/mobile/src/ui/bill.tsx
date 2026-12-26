import { space } from '@illdoit/shared';
import { View } from 'react-native';
import { Text } from './text';
import { useTextScale, useTheme } from './theme';

export interface BillLine {
  what: string;
  amount: string;
  /** A second, quieter line, such as where the money is. */
  note?: string | undefined;
  bad?: boolean;
}

/** Amounts in a column that lines up on the right, with a rule above the total. */
export function Bill({ lines, total }: { lines: BillLine[]; total?: BillLine | undefined }) {
  const theme = useTheme();
  const large = useTextScale() >= 1.4;
  const row = (line: BillLine, kind: 'body' | 'heading') => (
    <View
      key={line.what + line.amount}
      accessible
      accessibilityLabel={[line.what, line.amount, line.note].filter(Boolean).join(', ')}
      style={{
        flexDirection: large ? 'column' : 'row',
        justifyContent: 'space-between',
        gap: large ? 0 : space.l,
      }}
    >
      <View style={{ flexShrink: 1 }}>
        <Text kind={kind}>{line.what}</Text>
        {line.note ? (
          <Text kind="detail" color={line.bad ? 'danger' : 'muted'}>
            {line.note}
          </Text>
        ) : null}
      </View>
      <Text
        kind={kind === 'body' ? 'strong' : kind}
        style={{
          textAlign: large ? 'left' : 'right',
          fontVariant: ['tabular-nums'],
          flexShrink: large ? 1 : 0,
        }}
      >
        {line.amount}
      </Text>
    </View>
  );
  return (
    <View style={{ gap: space.m }}>
      {lines.map((line) => row(line, 'body'))}
      {total ? (
        <View style={{ borderTopWidth: 1, borderColor: theme.line, paddingTop: space.m }}>
          {row(total, 'heading')}
        </View>
      ) : null}
    </View>
  );
}

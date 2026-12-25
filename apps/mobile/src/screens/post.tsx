import { cents, formatUsd, space } from '@illdoit/shared';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { days } from '@/samples';
import { Button, Choice, Choices, Stepper } from '@/ui/controls';
import { LotPlan, type LotPart } from '@/ui/drawings/lot-plan';
import { feel } from '@/ui/haptics';
import { ActionBar, column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

const parts = [
  ['front', 'Front'],
  ['back', 'Back'],
  ['sides', 'Sides'],
] as const;

const preview = 'This is a preview. Posting isn’t connected yet, so nothing was sent.';

export function PostScreen() {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [selected, setSelected] = useState<ReadonlySet<LotPart>>(new Set(['front', 'back']));
  const [date, setDate] = useState('15');
  const [price, setPrice] = useState(4500);
  const [tried, setTried] = useState(false);
  const toggle = (part: LotPart) => {
    const next = new Set(selected);
    if (!next.delete(part)) next.add(part);
    setSelected(next);
  };
  const total = formatUsd(cents(price));

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.xl }}>
        <View style={[column, { gap: space.m }]}>
          <Text heading kind="title">
            Mow which parts?
          </Text>
          <LotPlan
            selected={selected}
            height={Math.min(300, Math.max(180, height * 0.3))}
            onToggle={(part) => {
              feel('select');
              toggle(part);
            }}
          />
          <Choices many label="Parts of the yard">
            {parts.map(([part, label]) => (
              <Choice
                key={part}
                label={label}
                selected={selected.has(part)}
                onPress={() => toggle(part)}
              />
            ))}
          </Choices>
          <Text heading kind="heading" style={{ marginTop: space.s }}>
            When?
          </Text>
          <Choices label="Day">
            {days.map((d) => (
              <Choice
                key={d.date}
                caption={d.day}
                label={d.date}
                selected={date === d.date}
                onPress={() => setDate(d.date)}
              />
            ))}
          </Choices>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: space.s,
              marginTop: space.s,
            }}
          >
            <View>
              <Text heading kind="heading">
                Your price
              </Text>
              <Text kind="detail" color="muted">
                Nearby: $40 to $55
              </Text>
            </View>
            <Stepper
              label="price"
              value={price}
              text={total.replace(/\.00$/, '')}
              min={1000}
              max={50000}
              step={500}
              onChange={setPrice}
            />
          </View>
        </View>
      </ScrollView>
      <ActionBar>
        {tried ? (
          <Text kind="detail" announce={preview}>
            {preview}
          </Text>
        ) : null}
        <Button
          label={selected.size ? `Post for ${total} total` : 'Pick a part of the yard'}
          disabled={selected.size === 0}
          onPress={() => setTried(true)}
        />
      </ActionBar>
    </View>
  );
}

import { radius, space, iconSize } from '@illdoit/shared';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Star from 'lucide-react-native/icons/star';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { rates, slots, type Worker } from '@/samples';
import { Button, Choice, Choices } from '@/ui/controls';
import { Portrait } from '@/ui/drawings/portrait';
import { Street } from '@/ui/drawings/street';
import { ActionBar, column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

const preview = 'This is a preview. Booking isn’t connected yet, so nothing was sent.';

export function WorkerScreen({ worker }: { worker: Worker }) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [slot, setSlot] = useState(1);
  const [tried, setTried] = useState(false);
  const map = Math.round(Math.min(290, Math.max(190, height * 0.3)));

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView>
        <Street height={map} ring />
        <View style={{ paddingHorizontal: space.xl, paddingBottom: space.xxl, marginTop: -50 }}>
          <View style={[column, { gap: space.m }]}>
            <View
              style={{
                alignSelf: 'flex-start',
                padding: 5,
                borderRadius: radius.full,
                backgroundColor: theme.bg,
              }}
            >
              <Portrait who={worker.id} size={96} />
            </View>
            <View>
              <Text heading kind="hero">
                {worker.name}
              </Text>
              <Text color="muted">14 jobs done within a mile of you</Text>
            </View>
            <View
              style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: space.xs }}
            >
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}
              >
                <Star size={iconSize.inline} color={theme.ink} fill={theme.ink} />
                <Text kind="detailStrong" style={{ flexShrink: 1 }}>
                  {worker.rating} from {worker.jobs} jobs
                </Text>
              </View>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}
              >
                <ShieldCheck size={iconSize.inline} color={theme.accent} />
                <Text kind="detailStrong" style={{ flexShrink: 1 }}>
                  ID and background checked
                </Text>
              </View>
            </View>
            <Text heading kind="heading" style={{ marginTop: space.s }}>
              Next free
            </Text>
            <Choices label="Open times">
              {slots.map((s, i) => (
                <Choice
                  key={s.spoken}
                  caption={s.day}
                  label={s.time}
                  selected={slot === i}
                  onPress={() => setSlot(i)}
                />
              ))}
            </Choices>
            <Text heading kind="heading" style={{ marginTop: space.s }}>
              Prices
            </Text>
            <View style={{ gap: space.m }}>
              {rates.map((r) => (
                <View
                  key={r.service}
                  accessible
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    columnGap: space.m,
                  }}
                >
                  <Text kind="strong">{r.service}</Text>
                  <Text>{r.price}</Text>
                </View>
              ))}
            </View>
            <Text heading kind="heading" style={{ marginTop: space.s }}>
              From neighbors
            </Text>
            <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start' }}>
              <Portrait who="luis" size={40} />
              <View
                style={{
                  flex: 1,
                  backgroundColor: theme.fill,
                  borderRadius: radius.l,
                  borderTopLeftRadius: space.xs,
                  padding: space.m,
                }}
              >
                <Text>Edged the walk without being asked. The whole street noticed.</Text>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
      <ActionBar>
        {tried ? (
          <Text kind="detail" announce={preview}>
            {preview}
          </Text>
        ) : null}
        <Button label={`Book ${slots[slot]?.spoken ?? ''}`} onPress={() => setTried(true)} />
      </ActionBar>
    </View>
  );
}

import { radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Snowflake from 'lucide-react-native/icons/snowflake';
import Star from 'lucide-react-native/icons/star';
import { useState } from 'react';
import { Platform, ScrollView, useWindowDimensions, View, type DimensionValue } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { workers, type Worker } from '@/samples';
import { SearchField } from '@/ui/controls';
import { Hand } from '@/ui/drawings/hand';
import { Portrait, type SamplePerson } from '@/ui/drawings/portrait';
import { Street } from '@/ui/drawings/street';
import { Banner, column, ListRow, Message } from '@/ui/surfaces';
import { Tap } from '@/ui/tap';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

const spots: Record<SamplePerson, { left?: DimensionValue; right?: DimensionValue; top: number }> =
  {
    ruth: { left: '11%', top: 0.24 },
    theo: { right: '7%', top: 0.16 },
    dana: { left: '39%', top: 0.5 },
    luis: { left: '20%', top: 0.5 },
  };

function Pin({ worker, top, onPress }: { worker: Worker; top: number; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Tap
      label={`${worker.name}, ${worker.free}`}
      onPress={onPress}
      style={{ alignItems: 'center' }}
    >
      <View style={{ padding: 3, borderRadius: radius.full, backgroundColor: theme.raised }}>
        <Portrait who={worker.id} size={top > 300 ? 56 : 52} />
      </View>
      <View
        style={{
          marginTop: -6,
          borderRadius: radius.s,
          backgroundColor: theme.ink,
          paddingHorizontal: space.s,
          paddingVertical: 1,
        }}
      >
        <Text kind="label" color="bg">
          {worker.free}
        </Text>
      </View>
    </Tap>
  );
}

export function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const map = Math.round(Math.min(420, Math.max(230, height * 0.4))) + insets.top;
  const words = query.trim().toLowerCase();
  const found = workers.filter((w) => `${w.name} ${w.does}`.toLowerCase().includes(words));
  const open = (id: string) => router.push({ pathname: '/worker/[id]', params: { id } });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.raised }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      {/* iOS insets the content below the status bar. Pull the drawing back up behind it. */}
      <View style={{ height: map, marginTop: Platform.OS === 'ios' ? -insets.top : 0 }}>
        <Street height={map} />
        {workers.map((w, i) => (
          <Animated.View
            key={w.id}
            entering={FadeInDown.delay(i * 70).reduceMotion(ReduceMotion.System)}
            style={{
              position: 'absolute',
              left: spots[w.id].left,
              right: spots[w.id].right,
              top: insets.top + (map - insets.top) * spots[w.id].top,
            }}
          >
            <Pin worker={w} top={map} onPress={() => open(w.id)} />
          </Animated.View>
        ))}
        <View
          style={{
            position: 'absolute',
            top: insets.top + space.s,
            left: space.l,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s,
            borderRadius: radius.full,
            backgroundColor: theme.raised,
            paddingHorizontal: space.m,
            paddingVertical: space.s,
          }}
        >
          <Hand size={20} color={theme.accent} />
          <Text kind="strong">Ferndale</Text>
        </View>
      </View>
      <View
        style={{
          marginTop: -radius.sheet,
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          backgroundColor: theme.raised,
          padding: space.xl,
        }}
      >
        <View style={[column, { gap: space.m }]}>
          <Text heading kind="hero">
            What needs doing?
          </Text>
          <SearchField
            label="Search for a job or a person"
            hint="My sink is leaking"
            value={query}
            onChange={setQuery}
          />
          {words ? null : (
            <Banner
              icon={Snowflake}
              title="3 inches due Thursday"
              detail="Have your drive plowed when it lands"
              onPress={() => open('dana')}
            />
          )}
          <View>
            {found.map((w) => (
              <ListRow
                key={w.id}
                label={`${w.name}, ${w.does}, ${w.rating} stars, ${w.away} away`}
                leading={<Portrait who={w.id} size={48} />}
                title={w.name}
                detail={w.does}
                onPress={() => open(w.id)}
                trailing={
                  <View style={{ alignItems: 'flex-end' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                      <Star size={14} color={theme.ink} fill={theme.ink} />
                      <Text kind="detailStrong">{w.rating}</Text>
                    </View>
                    <Text kind="detail" color="muted">
                      {w.away}
                    </Text>
                  </View>
                }
              />
            ))}
            {found.length === 0 ? (
              <Message
                title="No match nearby"
                detail="Try fewer words, or post the job and let people come to you."
                action={{ label: 'Post a job', onPress: () => router.push('/post') }}
              />
            ) : null}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

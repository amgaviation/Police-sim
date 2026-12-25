import {
  ArrowLeft,
  CalendarDays,
  Check,
  Heart,
  Inbox,
  Map as MapIcon,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  Star,
  UserRound,
} from 'lucide-react-native';
import { View, type DimensionValue } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import {
  Hand,
  Page,
  Portrait,
  Row,
  T,
  Tap,
  type Person,
  type ScreenProps,
  type Theme,
} from './kit';

// Direction 2. Place does the work: every screen starts from your street or your
// house, drawn as a plan, and people appear on it.
export const theBlock = (dark: boolean): Theme => ({
  dark,
  bg: dark ? '#0F1B1D' : '#F7FAF9',
  surface: dark ? '#24393C' : '#E3EDEA',
  raised: dark ? '#18272A' : '#FFFFFF',
  ink: dark ? '#EAF3F1' : '#10292B',
  muted: dark ? '#9DB3B1' : '#4C6564',
  line: dark ? '#2C4144' : '#CFDEDA',
  accent: dark ? '#4FD08F' : '#08734A',
  onAccent: dark ? '#06231A' : '#FFFFFF',
  accentText: dark ? '#4FD08F' : '#08734A',
  display: 'Gabarito_700Bold',
  body: 'Figtree_500Medium',
  bodyStrong: 'Figtree_700Bold',
});

const mapInk = (t: Theme) =>
  t.dark
    ? { land: '#152629', road: '#26393C', roof: '#33494C', yard: '#1D3A33', water: '#17384A' }
    : { land: '#E4EEE6', road: '#FFFFFF', roof: '#C3D0CC', yard: '#CBE2CF', water: '#BFDDE8' };

function Street({ t, height, ring }: { t: Theme; height: number; ring?: boolean }) {
  const c = mapInk(t);
  const lots: [number, number][] = [
    [22, 26],
    [78, 20],
    [134, 28],
    [246, 22],
    [304, 30],
    [360, 20],
    [22, 128],
    [80, 136],
    [136, 126],
    [246, 134],
    [304, 128],
    [362, 136],
    [24, 246],
    [80, 240],
    [246, 246],
    [304, 240],
    [360, 248],
    [24, 342],
    [82, 350],
    [138, 342],
    [248, 348],
    [306, 342],
    [362, 350],
  ];
  return (
    <Svg
      width="100%"
      height={height}
      viewBox={`0 0 400 ${height}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <Rect width={400} height={height} fill={c.land} />
      <Path d="M-10 410C80 380 120 430 200 412s130-40 220-6v80H-10Z" fill={c.water} />
      {lots.map(([x, y]) => (
        <G key={`${x}-${y}`}>
          <Rect x={x - 8} y={y - 8} width={48} height={62} rx={5} fill={c.yard} />
          <Rect x={x} y={y} width={28} height={24} rx={3} fill={c.roof} />
          <Path d={`M${x} ${y + 12}h28`} stroke={c.yard} strokeWidth={1.5} />
        </G>
      ))}
      <Path
        d="M-10 100C90 92 300 112 410 98M-10 212C120 222 280 204 410 216M206 -10C200 120 214 250 204 420"
        stroke={c.road}
        strokeWidth={20}
        fill="none"
      />
      <Path
        d="M-10 318C90 326 150 312 204 316S330 326 410 314"
        stroke={c.road}
        strokeWidth={14}
        fill="none"
      />
      {ring ? (
        <Circle
          cx={206}
          cy={150}
          r={112}
          fill={t.accent}
          fillOpacity={0.13}
          stroke={t.accent}
          strokeWidth={2.5}
        />
      ) : null}
    </Svg>
  );
}

function Pin({
  t,
  who,
  left,
  top,
  tag,
}: {
  t: Theme;
  who: Person;
  left: DimensionValue;
  top: number;
  tag: string;
}) {
  return (
    <Tap label={`${who}, ${tag}`} style={{ position: 'absolute', left, top, alignItems: 'center' }}>
      <View style={{ padding: 3, borderRadius: 30, backgroundColor: t.raised }}>
        <Portrait who={who} size={52} bg={t.dark ? '#3A5558' : t.surface} />
      </View>
      <View
        style={{ marginTop: -5, borderRadius: 10, backgroundColor: t.ink, paddingHorizontal: 8 }}
      >
        <T size={12} line={19} font={t.bodyStrong} color={t.bg}>
          {tag}
        </T>
      </View>
    </Tap>
  );
}

function Tabs({ t }: { t: Theme }) {
  const items = [
    ['Block', MapIcon],
    ['Plans', CalendarDays],
    ['Inbox', Inbox],
    ['You', UserRound],
  ] as const;
  return (
    <Row
      style={{
        backgroundColor: t.raised,
        borderTopWidth: 1,
        borderColor: t.line,
        paddingTop: 6,
        paddingBottom: 14,
      }}
    >
      {items.map(([label, Icon], i) => (
        <Tap
          key={label}
          label={label}
          selected={i === 0}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}
        >
          <Icon size={23} color={i === 0 ? t.accentText : t.muted} strokeWidth={2.1} />
          <T size={12} font={t.bodyStrong} color={i === 0 ? t.accentText : t.muted}>
            {label}
          </T>
        </Tap>
      ))}
    </Row>
  );
}

export function BlockHome({ t, compact }: ScreenProps) {
  const mapHeight = compact ? 262 : 420;
  const free = [
    ['dana', 'Dana W.', 'Yards and snow', '4.9', '1.2 mi'],
    ['theo', 'Theo B.', 'Handyman, mounting', '4.8', '0.8 mi'],
    ['ruth', 'Ruth K.', 'Pets, house-sitting', '5.0', '0.4 mi'],
  ] as const;
  return (
    <View style={{ flex: 1, backgroundColor: t.raised }}>
      <View style={{ height: mapHeight }}>
        <Street t={t} height={mapHeight} />
        <Pin t={t} who="ruth" left="12%" top={compact ? 104 : 104} tag="Free now" />
        <Pin t={t} who="theo" left="68%" top={compact ? 62 : 120} tag="Free at 3" />
        <Pin t={t} who="dana" left="40%" top={compact ? 130 : 236} tag="Free now" />
        <Row
          style={{
            position: 'absolute',
            top: 44,
            left: 16,
            gap: 8,
            backgroundColor: t.raised,
            borderRadius: 24,
            paddingHorizontal: 14,
            height: 44,
          }}
        >
          <Hand size={20} color={t.accent} />
          <T size={16} font={t.bodyStrong} color={t.ink}>
            Ferndale
          </T>
        </Row>
      </View>
      <View
        style={{
          flex: 1,
          marginTop: -26,
          borderTopLeftRadius: 26,
          borderTopRightRadius: 26,
          backgroundColor: t.raised,
          paddingHorizontal: 20,
          paddingTop: 20,
          overflow: 'hidden',
        }}
      >
        <T heading size={compact ? 28 : 32} line={compact ? 32 : 37} font={t.display} color={t.ink}>
          What needs doing?
        </T>
        <Tap
          label="Search for a job or a person"
          style={{
            marginTop: 12,
            minHeight: 54,
            borderRadius: 16,
            backgroundColor: t.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 16,
          }}
        >
          <Search size={21} color={t.muted} />
          <T size={17} font={t.body} color={t.muted}>
            My sink is leaking
          </T>
        </Tap>
        <Tap
          label="Snow watch. Three inches Thursday. Set up a plow."
          style={{
            marginTop: 12,
            borderRadius: 16,
            backgroundColor: t.accent,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
        >
          <Snowflake size={24} color={t.onAccent} />
          <View style={{ flex: 1 }}>
            <T size={17} line={21} font={t.bodyStrong} color={t.onAccent}>
              3 inches due Thursday
            </T>
            <T size={15} line={19} font={t.body} color={t.onAccent}>
              Have your drive plowed when it lands
            </T>
          </View>
        </Tap>
        <View style={{ marginTop: 10 }}>
          {free.map(([who, name, does, stars, away]) => (
            <Tap
              key={who}
              label={`${name}, ${does}, ${stars} stars, ${away}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}
            >
              <Portrait who={who} size={48} bg={t.surface} />
              <View style={{ flex: 1 }}>
                <T size={17} line={22} font={t.bodyStrong} color={t.ink}>
                  {name}
                </T>
                <T size={15} line={20} font={t.body} color={t.muted}>
                  {does}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Row style={{ gap: 4 }}>
                  <Star size={14} color={t.ink} fill={t.ink} />
                  <T size={15} line={20} font={t.bodyStrong} color={t.ink}>
                    {stars}
                  </T>
                </Row>
                <T size={14} line={20} font={t.body} color={t.muted}>
                  {away}
                </T>
              </View>
            </Tap>
          ))}
        </View>
      </View>
      <Tabs t={t} />
    </View>
  );
}

function LotPlan({ t, height }: { t: Theme; height: number }) {
  const c = mapInk(t);
  const on = { fill: t.accent, fillOpacity: t.dark ? 0.42 : 0.3, stroke: t.accent, strokeWidth: 3 };
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 340 260"
      accessibilityLabel="Plan of your lot. Front and back yards selected."
    >
      <Rect x={2} y={2} width={336} height={222} rx={14} fill={c.yard} />
      <Rect x={14} y={14} width={312} height={66} rx={8} {...on} />
      <Rect x={14} y={156} width={196} height={56} rx={8} {...on} />
      <Rect
        x={74}
        y={90}
        width={150}
        height={56}
        rx={5}
        fill={t.raised}
        stroke={t.ink}
        strokeWidth={2.5}
      />
      <Path
        d="M74 118h150M112 90l-14 28 14 28M186 90l14 28-14 28"
        stroke={t.ink}
        strokeWidth={1.5}
        fill="none"
        opacity={0.45}
      />
      <Rect x={236} y={98} width={62} height={126} fill={c.road} />
      <Rect x={236} y={90} width={62} height={48} rx={4} fill={c.roof} />
      <Circle cx={286} cy={46} r={18} fill={t.accent} fillOpacity={0.55} />
      <Circle cx={40} cy={184} r={13} fill={t.accent} fillOpacity={0.55} />
      <Rect x={0} y={228} width={340} height={32} fill={c.road} />
      <Path d="M8 244h324" stroke={t.muted} strokeWidth={2} strokeDasharray="14 12" opacity={0.5} />
    </Svg>
  );
}

export function BlockPost({ t, compact }: ScreenProps) {
  const areas = [
    ['Front', true],
    ['Back', true],
    ['Sides', false],
  ] as const;
  const days = [
    ['Fri', '14', false],
    ['Sat', '15', true],
    ['Sun', '16', false],
    ['Mon', '17', false],
  ] as const;
  return (
    <Page
      t={t}
      footer={
        <View
          style={{
            backgroundColor: t.raised,
            borderTopWidth: 1,
            borderColor: t.line,
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 26,
          }}
        >
          <Tap
            label="Post for $45.00 total"
            style={{
              backgroundColor: t.accent,
              borderRadius: 18,
              minHeight: 58,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={20} font={t.display} color={t.onAccent}>
              Post for $45.00 total
            </T>
          </Tap>
        </View>
      }
    >
      <Row style={{ gap: 6, marginLeft: -10 }}>
        <Tap label="Back" style={{ width: 44, alignItems: 'center', justifyContent: 'center' }}>
          <ArrowLeft size={25} color={t.ink} />
        </Tap>
        <T heading size={26} line={32} font={t.display} color={t.ink}>
          Mow which parts?
        </T>
      </Row>
      <View style={{ marginTop: 6 }}>
        <LotPlan t={t} height={compact ? 190 : 300} />
      </View>
      <Row style={{ gap: 8, marginTop: 10 }}>
        {areas.map(([label, on]) => (
          <Tap
            key={label}
            label={label}
            selected={on}
            style={{
              flex: 1,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: on ? t.accent : t.line,
              backgroundColor: on ? t.surface : t.raised,
              flexDirection: 'row',
              gap: 6,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {on ? <Check size={18} color={t.accentText} strokeWidth={3} /> : null}
            <T size={17} font={t.bodyStrong} color={t.ink}>
              {label}
            </T>
          </Tap>
        ))}
      </Row>
      <T heading size={20} font={t.display} color={t.ink} style={{ marginTop: compact ? 16 : 24 }}>
        When?
      </T>
      <Row style={{ gap: 8, marginTop: 8 }}>
        {days.map(([d, n, on]) => (
          <Tap
            key={d}
            label={`${d} ${n}`}
            selected={on}
            style={{
              flex: 1,
              borderRadius: 14,
              paddingVertical: 8,
              alignItems: 'center',
              backgroundColor: on ? t.accent : t.surface,
            }}
          >
            <T size={14} line={18} font={t.body} color={on ? t.onAccent : t.muted}>
              {d}
            </T>
            <T size={21} line={25} font={t.display} color={on ? t.onAccent : t.ink}>
              {n}
            </T>
          </Tap>
        ))}
      </Row>
      <Row style={{ marginTop: compact ? 16 : 24, justifyContent: 'space-between' }}>
        <View>
          <T heading size={20} font={t.display} color={t.ink}>
            Your price
          </T>
          <T size={15} font={t.body} color={t.muted}>
            Nearby: $40 to $55
          </T>
        </View>
        <Row style={{ gap: 12 }}>
          <Tap
            label="Lower price"
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: t.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Minus size={22} color={t.ink} />
          </Tap>
          <T size={32} line={38} font={t.display} color={t.ink}>
            $45
          </T>
          <Tap
            label="Raise price"
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: t.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Plus size={22} color={t.ink} />
          </Tap>
        </Row>
      </Row>
    </Page>
  );
}

export function BlockWorker({ t, compact }: ScreenProps) {
  const mapHeight = compact ? 196 : 290;
  const slots = [
    ['Today', '4:00'],
    ['Sat', '9:00'],
    ['Sat', '11:30'],
    ['Sun', '1:00'],
  ] as const;
  const work = [
    ['Mowing', '$45 a visit'],
    ['Leaf cleanup', '$38 an hour'],
    ['Snow, up to two cars', '$55 a visit'],
  ] as const;
  return (
    <Page
      t={t}
      pad={0}
      footer={
        <View
          style={{
            backgroundColor: t.raised,
            borderTopWidth: 1,
            borderColor: t.line,
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 26,
          }}
        >
          <Tap
            label="Book Saturday at 9:00"
            style={{
              backgroundColor: t.accent,
              borderRadius: 18,
              minHeight: 58,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={20} font={t.display} color={t.onAccent}>
              Book Saturday at 9:00
            </T>
          </Tap>
        </View>
      }
    >
      <View style={{ height: mapHeight, marginTop: -48 }}>
        <Street t={t} height={mapHeight} ring />
        <Row
          style={{
            position: 'absolute',
            top: 44,
            left: 16,
            right: 16,
            justifyContent: 'space-between',
          }}
        >
          {[['Back', ArrowLeft] as const, ['Save Dana', Heart] as const].map(([label, Icon]) => (
            <Tap
              key={label}
              label={label}
              style={{
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: t.raised,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon size={23} color={t.ink} />
            </Tap>
          ))}
        </Row>
      </View>
      <View style={{ paddingHorizontal: 20, marginTop: -46 }}>
        <View
          style={{ alignSelf: 'flex-start', padding: 5, borderRadius: 60, backgroundColor: t.bg }}
        >
          <Portrait who="dana" size={96} bg={t.surface} />
        </View>
        <T heading size={34} line={40} font={t.display} color={t.ink} style={{ marginTop: 4 }}>
          Dana Whitlock
        </T>
        <T size={17} line={24} font={t.body} color={t.muted}>
          14 jobs done within a mile of you
        </T>
        <Row style={{ gap: 18, marginTop: 10, flexWrap: 'wrap' }}>
          <Row style={{ gap: 6 }}>
            <Star size={18} color={t.ink} fill={t.ink} />
            <T size={16} font={t.bodyStrong} color={t.ink}>
              4.9 from 212 jobs
            </T>
          </Row>
          <Row style={{ gap: 6 }}>
            <ShieldCheck size={19} color={t.accentText} />
            <T size={16} font={t.bodyStrong} color={t.ink}>
              ID and background
            </T>
          </Row>
        </Row>
        <Row style={{ gap: 8, marginTop: 18 }}>
          {slots.map(([d, h], i) => (
            <Tap
              key={d + h}
              label={`${d} at ${h}`}
              selected={i === 1}
              style={{
                flex: 1,
                borderRadius: 14,
                alignItems: 'center',
                paddingVertical: 8,
                backgroundColor: i === 1 ? t.accent : t.surface,
              }}
            >
              <T size={14} line={18} font={t.body} color={i === 1 ? t.onAccent : t.muted}>
                {d}
              </T>
              <T size={18} line={23} font={t.display} color={i === 1 ? t.onAccent : t.ink}>
                {h}
              </T>
            </Tap>
          ))}
        </Row>
        <View style={{ marginTop: 14 }}>
          {work.map(([a, b]) => (
            <Row key={a} style={{ justifyContent: 'space-between', minHeight: 46 }}>
              <T size={17} font={t.bodyStrong} color={t.ink}>
                {a}
              </T>
              <T size={17} font={t.body} color={t.ink}>
                {b}
              </T>
            </Row>
          ))}
        </View>
        <Row style={{ gap: 12, alignItems: 'flex-start', marginTop: 12 }}>
          <Portrait who="ruth" size={40} bg={t.surface} />
          <View
            style={{
              flex: 1,
              backgroundColor: t.surface,
              borderRadius: 18,
              borderTopLeftRadius: 4,
              padding: 14,
            }}
          >
            <T size={16} line={23} font={t.body} color={t.ink}>
              She edged the walk without being asked. The whole street noticed.
            </T>
          </View>
        </Row>
      </View>
    </Page>
  );
}

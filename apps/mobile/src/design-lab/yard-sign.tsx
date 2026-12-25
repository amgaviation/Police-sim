import {
  Camera,
  Check,
  House,
  MessageSquare,
  ClipboardList,
  Search,
  Star,
  User,
  X,
} from 'lucide-react-native';
import { View } from 'react-native';
import { Hand, Page, Portrait, Row, T, Tap, type ScreenProps, type Theme } from './kit';

// Direction 1. Type does the work: the app speaks in one big, fillable sentence,
// the way a hand-lettered sign in a front yard does.
export const yardSign = (dark: boolean): Theme => ({
  dark,
  bg: dark ? '#141816' : '#FFFFFF',
  surface: dark ? '#1F2522' : '#EEF1EE',
  raised: dark ? '#29302C' : '#FFFFFF',
  ink: dark ? '#F3F6F3' : '#16211C',
  muted: dark ? '#A9B4AD' : '#55625B',
  line: dark ? '#37403B' : '#D3DAD5',
  accent: dark ? '#FF6A4D' : '#CE3218',
  onAccent: dark ? '#1C0B06' : '#FFFFFF',
  accentText: dark ? '#FF8068' : '#CE3218',
  display: 'BarlowCondensed_800ExtraBold',
  body: 'Barlow_500Medium',
  bodyStrong: 'Barlow_700Bold',
});

function Tabs({ t }: { t: Theme }) {
  const items = [
    ['Home', House],
    ['Jobs', ClipboardList],
    ['Messages', MessageSquare],
    ['You', User],
  ] as const;
  return (
    <Row
      style={{
        borderTopWidth: 1,
        borderColor: t.line,
        backgroundColor: t.bg,
        paddingBottom: 14,
        paddingTop: 6,
      }}
    >
      {items.map(([label, Icon], i) => (
        <Tap
          key={label}
          label={label}
          selected={i === 0}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}
        >
          <Icon size={23} color={i === 0 ? t.accentText : t.muted} strokeWidth={2.2} />
          <T size={12} font={t.bodyStrong} color={i === 0 ? t.accentText : t.muted}>
            {label}
          </T>
        </Tap>
      ))}
    </Row>
  );
}

export function YardSignHome({ t, compact }: ScreenProps) {
  const big = compact ? 52 : 72;
  const jobs = [
    ['Take the bins out', '$12'],
    ['Mow front and back', '$45'],
    ['Fix a dripping faucet', '$85'],
    ['Walk the dog', '$20'],
    ['Haul away a couch', '$70'],
    ['Hang three shelves', '$60'],
  ] as const;
  return (
    <Page t={t} footer={<Tabs t={t} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 8 }}>
          <Hand size={28} color={t.accent} />
          <T size={24} line={28} font={t.display} color={t.ink}>
            I’ll Do It
          </T>
        </Row>
        <T size={15} font={t.bodyStrong} color={t.muted}>
          Ferndale 48220
        </T>
      </Row>

      <T
        heading
        size={big}
        line={big * 0.94}
        font={t.display}
        color={t.ink}
        style={{ marginTop: compact ? 20 : 34, letterSpacing: -0.6 }}
      >
        {'I need\nsomebody to'}
      </T>
      <Tap
        label="Say what you need done"
        style={{
          borderBottomWidth: 5,
          borderColor: t.accent,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: 4,
        }}
      >
        <T
          size={big * 0.82}
          line={big}
          font={t.display}
          color={t.muted}
          style={{ letterSpacing: -0.6 }}
        >
          plow the drive
        </T>
        <Search size={30} color={t.accentText} strokeWidth={2.6} />
      </Tap>

      <Tap
        label="Dana is on the way, 8 minutes out"
        style={{
          marginTop: 22,
          backgroundColor: t.accent,
          borderRadius: 6,
          paddingHorizontal: 14,
          paddingVertical: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <Portrait who="dana" size={42} bg={t.dark ? '#FFD5CB' : '#F7C9BE'} />
        <View style={{ flex: 1 }}>
          <T size={22} line={24} font={t.display} color={t.onAccent}>
            Dana’s 8 minutes out
          </T>
          <T size={15} line={19} font={t.body} color={t.onAccent}>
            Leaf cleanup, today at 2:00
          </T>
        </View>
      </Tap>

      <T
        heading
        size={17}
        font={t.bodyStrong}
        color={t.muted}
        style={{ marginTop: 26, marginBottom: 2 }}
      >
        What neighbors are paying
      </T>
      {jobs.map(([name, price]) => (
        <Tap
          key={name}
          label={`${name}, about ${price}`}
          style={{
            borderBottomWidth: 1,
            borderColor: t.line,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingVertical: 9,
          }}
        >
          <T size={29} line={33} font={t.display} color={t.ink}>
            {name}
          </T>
          <T size={29} line={33} font={t.display} color={t.ink}>
            {price}
          </T>
        </Tap>
      ))}
    </Page>
  );
}

function Blank({ t, children, size }: { t: Theme; children: string; size: number }) {
  return (
    <Tap
      label={`Change ${children}`}
      style={{ borderBottomWidth: 4, borderColor: t.accent, alignSelf: 'flex-start' }}
    >
      <T
        size={size}
        line={size}
        font={t.display}
        color={t.accentText}
        style={{ letterSpacing: -0.5 }}
      >
        {children}
      </T>
    </Tap>
  );
}

export function YardSignPost({ t, compact }: ScreenProps) {
  const size = compact ? 46 : 62;
  const word = (s: string) => (
    <T size={size} line={size} font={t.display} color={t.ink} style={{ letterSpacing: -0.5 }}>
      {s}
    </T>
  );
  return (
    <Page
      t={t}
      footer={
        <View
          style={{
            padding: 20,
            paddingTop: 12,
            paddingBottom: 26,
            borderTopWidth: 1,
            borderColor: t.line,
          }}
        >
          <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <T size={16} font={t.body} color={t.muted}>
              You pay, all in
            </T>
            <T size={26} line={28} font={t.display} color={t.ink}>
              $45.00
            </T>
          </Row>
          <Tap
            label="Put it up"
            style={{
              backgroundColor: t.accent,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 58,
            }}
          >
            <T size={28} line={32} font={t.display} color={t.onAccent}>
              Put it up
            </T>
          </Tap>
        </View>
      }
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <Tap label="Close" style={{ width: 48, justifyContent: 'center' }}>
          <X size={28} color={t.ink} />
        </Tap>
        <T size={15} font={t.bodyStrong} color={t.muted}>
          Draft saved
        </T>
      </Row>
      <View style={{ marginTop: compact ? 8 : 24, gap: compact ? 6 : 10 }}>
        <Row style={{ flexWrap: 'wrap', gap: 11 }}>
          {word('Mow my')}
          <Blank t={t} size={size}>
            front yard
          </Blank>
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 11 }}>
          {word('on')}
          <Blank t={t} size={size}>
            Saturday
          </Blank>
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 11 }}>
          <Blank t={t} size={size}>
            before noon
          </Blank>
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 11 }}>
          {word('for')}
          <Blank t={t} size={size}>
            $45
          </Blank>
        </Row>
      </View>
      <T size={16} font={t.body} color={t.muted} style={{ marginTop: 16 }}>
        Tap any underlined part to change it. Most yards this size go for $40 to $55.
      </T>
      <Row style={{ gap: 10, marginTop: 18 }}>
        <Tap
          label="Add photos"
          style={{
            flex: 1,
            minHeight: 76,
            borderWidth: 2,
            borderColor: t.line,
            borderRadius: 6,
            justifyContent: 'center',
            paddingHorizontal: 14,
            gap: 4,
          }}
        >
          <Camera size={22} color={t.ink} />
          <T size={16} line={20} font={t.bodyStrong} color={t.ink}>
            Show the yard
          </T>
        </Tap>
        <Tap
          label="Mower provided by worker"
          selected
          style={{
            flex: 1,
            minHeight: 76,
            backgroundColor: t.surface,
            borderRadius: 6,
            justifyContent: 'center',
            paddingHorizontal: 14,
            gap: 4,
          }}
        >
          <Check size={22} color={t.ink} />
          <T size={16} line={20} font={t.bodyStrong} color={t.ink}>
            Mower included
          </T>
        </Tap>
      </Row>
    </Page>
  );
}

export function YardSignWorker({ t, compact }: ScreenProps) {
  const name = compact ? 66 : 88;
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
        <Row
          style={{
            padding: 20,
            paddingTop: 12,
            paddingBottom: 26,
            gap: 10,
            borderTopWidth: 1,
            borderColor: t.line,
          }}
        >
          <Tap
            label="Message Dana"
            style={{
              width: 58,
              height: 58,
              borderWidth: 2,
              borderColor: t.ink,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MessageSquare size={24} color={t.ink} />
          </Tap>
          <Tap
            label="Book Dana"
            style={{
              flex: 1,
              height: 58,
              backgroundColor: t.accent,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={28} line={32} font={t.display} color={t.onAccent}>
              Book Dana
            </T>
          </Tap>
        </Row>
      }
    >
      <View
        style={{
          backgroundColor: t.accent,
          marginTop: -48,
          paddingTop: compact ? 56 : 72,
          paddingHorizontal: 20,
          overflow: 'hidden',
        }}
      >
        <T
          heading
          size={name}
          line={name * 0.86}
          font={t.display}
          color={t.onAccent}
          style={{ letterSpacing: -1.5 }}
        >
          {'Dana\nWhitlock'}
        </T>
        <Row
          style={{
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            marginTop: compact ? -44 : -52,
          }}
        >
          <View style={{ paddingBottom: 18, flex: 1 }}>
            <T size={18} line={24} font={t.bodyStrong} color={t.onAccent}>
              Yards and snow, 1.2 miles away
            </T>
          </View>
          <Portrait who="dana" size={compact ? 140 : 172} bg="transparent" radius={0} />
        </Row>
      </View>
      <View style={{ paddingHorizontal: 20 }}>
        <Row style={{ paddingVertical: 14, gap: 22, borderBottomWidth: 1, borderColor: t.line }}>
          <Row style={{ gap: 6 }}>
            <Star size={20} color={t.ink} fill={t.ink} />
            <T size={28} line={32} font={t.display} color={t.ink}>
              4.9
            </T>
          </Row>
          <T size={28} line={32} font={t.display} color={t.ink}>
            212 jobs
          </T>
          <T size={28} line={32} font={t.display} color={t.ink}>
            Free Saturday
          </T>
        </Row>
        {work.map(([a, b]) => (
          <Row
            key={a}
            style={{
              justifyContent: 'space-between',
              minHeight: 50,
              borderBottomWidth: 1,
              borderColor: t.line,
            }}
          >
            <T size={18} font={t.bodyStrong} color={t.ink}>
              {a}
            </T>
            <T size={18} font={t.body} color={t.ink}>
              {b}
            </T>
          </Row>
        ))}
        <Row style={{ gap: 8, marginTop: 14 }}>
          <Check size={20} color={t.accentText} strokeWidth={3} />
          <T size={16} font={t.body} color={t.ink}>
            ID checked. Background check passed Nov 2026.
          </T>
        </Row>
        <T
          size={31}
          line={33}
          font={t.display}
          color={t.ink}
          style={{ marginTop: 22, letterSpacing: -0.2 }}
        >
          “She edged the walk without being asked. Whole street noticed.”
        </T>
        <T size={16} font={t.body} color={t.muted} style={{ marginTop: 6 }}>
          Ruth, mowing, October
        </T>
      </View>
    </Page>
  );
}

import {
  Camera,
  ChevronRight,
  CircleDollarSign,
  House,
  MessageCircle,
  RotateCw,
  Ticket,
  UserRound,
  X,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Hand, Page, Portrait, Row, T, Tap, type ScreenProps, type Theme } from './kit';

// Direction 3. The record does the work: every job is one ticket that both sides can
// read, from request to receipt. Nothing about price or status is left to guess.
export const workOrder = (dark: boolean): Theme => ({
  dark,
  bg: dark ? '#17191C' : '#DFE3E6',
  surface: dark ? '#33383D' : '#EEF1F3',
  raised: dark ? '#24282C' : '#FFFFFF',
  ink: dark ? '#F4F6F7' : '#1A1E22',
  muted: dark ? '#AFB7BE' : '#545D66',
  line: dark ? '#454C53' : '#C5CCD2',
  accent: '#FFC61A',
  onAccent: '#1A1E22',
  accentText: dark ? '#FFC61A' : '#1A1E22',
  display: 'FamiljenGrotesk_700Bold',
  body: 'AtkinsonHyperlegibleNext_400Regular',
  bodyStrong: 'AtkinsonHyperlegibleNext_700Bold',
});

function Tear({ t }: { t: Theme }) {
  return (
    <Row style={{ height: 22, marginHorizontal: -11 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.bg }} />
      <View style={{ flex: 1, borderTopWidth: 2, borderStyle: 'dashed', borderColor: t.line }} />
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.bg }} />
    </Row>
  );
}

function TicketCard({ t, children }: { t: Theme; children: ReactNode }) {
  return (
    <View style={{ backgroundColor: t.raised, borderRadius: 14, overflow: 'hidden' }}>
      {children}
    </View>
  );
}

function Tabs({ t }: { t: Theme }) {
  const items = [
    ['Home', House],
    ['Jobs', Ticket],
    ['Chat', MessageCircle],
    ['Money', CircleDollarSign],
    ['You', UserRound],
  ] as const;
  return (
    <Row style={{ backgroundColor: t.raised, paddingTop: 6, paddingBottom: 14 }}>
      {items.map(([label, Icon], i) => (
        <Tap
          key={label}
          label={label}
          selected={i === 0}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 3,
              borderRadius: 14,
              backgroundColor: i === 0 ? t.accent : 'transparent',
            }}
          >
            <Icon size={21} color={i === 0 ? t.onAccent : t.muted} strokeWidth={2.1} />
          </View>
          <T size={12} font={t.bodyStrong} color={i === 0 ? t.ink : t.muted}>
            {label}
          </T>
        </Tap>
      ))}
    </Row>
  );
}

export function OrderHome({ t, compact }: ScreenProps) {
  const steps = ['Booked', 'On the way', 'Working', 'Approve'];
  const again = [
    ['Bins to the curb', 'Luis, Tuesdays', '$12.00'],
    ['Dog walk, 30 min', 'Ruth, last Friday', '$20.00'],
    ['Gutter cleaning', 'Theo, in October', '$110.00'],
  ] as const;
  return (
    <Page t={t} pad={14} footer={<Tabs t={t} />}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 14 }}>
        <T heading size={30} line={36} font={t.display} color={t.ink}>
          One job today
        </T>
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: t.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Hand size={26} color={t.onAccent} />
        </View>
      </Row>
      <TicketCard t={t}>
        <View style={{ padding: 16, paddingBottom: 6 }}>
          <Row style={{ gap: 12 }}>
            <Portrait who="dana" size={52} bg={t.surface} radius={10} />
            <View style={{ flex: 1 }}>
              <T size={22} line={27} font={t.display} color={t.ink}>
                Leaf cleanup
              </T>
              <T size={16} line={21} font={t.body} color={t.muted}>
                Dana Whitlock, 2:00 today
              </T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size={26} line={29} font={t.display} color={t.ink}>
                8 min
              </T>
              <T size={14} line={18} font={t.body} color={t.muted}>
                away
              </T>
            </View>
          </Row>
          <Row style={{ gap: 5, marginTop: 16 }}>
            {steps.map((s, i) => (
              <View key={s} style={{ flex: 1 }}>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: i <= 1 ? t.accentText : t.surface,
                  }}
                />
                <T
                  size={13}
                  line={20}
                  font={i === 1 ? t.bodyStrong : t.body}
                  color={i === 1 ? t.ink : t.muted}
                >
                  {s}
                </T>
              </View>
            ))}
          </Row>
        </View>
        <Tear t={t} />
        <Row style={{ paddingHorizontal: 16, paddingBottom: 14, justifyContent: 'space-between' }}>
          <T size={16} font={t.body} color={t.muted}>
            Charged when it’s done
          </T>
          <T size={18} font={t.bodyStrong} color={t.ink}>
            $76.00
          </T>
        </Row>
      </TicketCard>

      <Tap
        label="Start a new job"
        style={{
          marginTop: 14,
          borderRadius: 14,
          backgroundColor: t.accent,
          padding: 16,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ flex: 1 }}>
          <T size={compact ? 24 : 27} line={compact ? 28 : 32} font={t.display} color={t.onAccent}>
            What’s the job?
          </T>
          <T size={16} font={t.body} color={t.onAccent}>
            Say it in your own words
          </T>
        </View>
        <ChevronRight size={28} color={t.onAccent} />
      </Tap>

      <T
        heading
        size={20}
        font={t.display}
        color={t.ink}
        style={{ marginTop: 22, marginBottom: 8, marginLeft: 6 }}
      >
        Have it done again
      </T>
      <TicketCard t={t}>
        {again.map(([a, b, c], i) => (
          <Tap
            key={a}
            label={`${a}, ${b}, ${c}. Book again.`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 16,
              paddingVertical: 11,
              borderTopWidth: i ? 1 : 0,
              borderColor: t.line,
            }}
          >
            <View style={{ flex: 1 }}>
              <T size={17} line={22} font={t.bodyStrong} color={t.ink}>
                {a}
              </T>
              <T size={15} line={20} font={t.body} color={t.muted}>
                {b}
              </T>
            </View>
            <T size={17} font={t.body} color={t.ink} style={{ marginRight: 12 }}>
              {c}
            </T>
            <RotateCw size={20} color={t.ink} />
          </Tap>
        ))}
      </TicketCard>
    </Page>
  );
}

export function OrderPost({ t, compact }: ScreenProps) {
  const rows = [
    ['Where', 'Home, front and back'],
    ['When', 'Sat May 15, before noon'],
    ['Tools', 'Worker brings a mower'],
    ['Look out for', 'Side gate sticks'],
  ] as const;
  const modes = ['Now', 'Once', 'Repeat', 'If it snows'];
  return (
    <Page
      t={t}
      pad={14}
      footer={
        <View style={{ paddingHorizontal: 14, paddingBottom: 26, paddingTop: 10 }}>
          <Tap
            label="Send it out"
            style={{
              minHeight: 58,
              borderRadius: 14,
              backgroundColor: t.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={21} font={t.display} color={t.onAccent}>
              Send it out
            </T>
          </Tap>
        </View>
      }
    >
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 6 }}>
        <T heading size={30} line={36} font={t.display} color={t.ink}>
          New job
        </T>
        <Tap label="Close" style={{ width: 48, alignItems: 'flex-end', justifyContent: 'center' }}>
          <X size={26} color={t.ink} />
        </Tap>
      </Row>
      <Row
        style={{
          backgroundColor: t.raised,
          borderRadius: 14,
          padding: 4,
          marginTop: 8,
          marginBottom: 12,
        }}
      >
        {modes.map((m, i) => (
          <Tap
            key={m}
            label={m}
            selected={i === 1}
            style={{
              flex: i === 3 ? 1.35 : 1,
              minHeight: 44,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: i === 1 ? t.ink : 'transparent',
            }}
          >
            <T size={15} font={t.bodyStrong} color={i === 1 ? t.raised : t.ink} lines={1}>
              {m}
            </T>
          </Tap>
        ))}
      </Row>
      <TicketCard t={t}>
        <View style={{ padding: 16, paddingBottom: 4 }}>
          <T size={28} line={33} font={t.display} color={t.ink}>
            Mow the lawn
          </T>
          {rows.map(([a, b]) => (
            <Tap
              key={a}
              label={`${a}: ${b}. Change.`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderBottomWidth: 1,
                borderColor: t.line,
                minHeight: compact ? 48 : 54,
              }}
            >
              <T size={15} font={t.body} color={t.muted} style={{ width: 98 }}>
                {a}
              </T>
              <T size={17} font={t.bodyStrong} color={t.ink} style={{ flex: 1 }} lines={1}>
                {b}
              </T>
              <ChevronRight size={18} color={t.muted} />
            </Tap>
          ))}
          <Tap
            label="Add photos"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: compact ? 48 : 58,
            }}
          >
            <Camera size={22} color={t.ink} />
            <T size={17} font={t.bodyStrong} color={t.ink}>
              Add a photo of the yard
            </T>
          </Tap>
        </View>
        <Tear t={t} />
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 3 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={16} font={t.body} color={t.muted}>
              Mowing
            </T>
            <T size={16} font={t.body} color={t.ink}>
              $45.00
            </T>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={16} font={t.body} color={t.muted}>
              Our fee to you
            </T>
            <T size={16} font={t.body} color={t.ink}>
              $0.00
            </T>
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <T size={20} font={t.display} color={t.ink}>
              You pay
            </T>
            <T size={30} line={34} font={t.display} color={t.ink}>
              $45.00
            </T>
          </Row>
        </View>
      </TicketCard>
    </Page>
  );
}

export function OrderWorker({ t, compact }: ScreenProps) {
  const facts = [
    ['ID', 'Checked Nov 2026'],
    ['Background check', 'Passed Nov 2026'],
    ['Jobs done', '212'],
    ['Shows up on time', '98%'],
  ] as const;
  const work = [
    ['Mowing', '$45.00 a visit'],
    ['Leaf cleanup', '$38.00 an hour'],
    ['Snow, up to two cars', '$55.00 a visit'],
  ] as const;
  return (
    <Page
      t={t}
      pad={14}
      footer={
        <Row style={{ paddingHorizontal: 14, paddingBottom: 26, paddingTop: 10, gap: 10 }}>
          <Tap
            label="Message Dana"
            style={{
              width: 58,
              height: 58,
              borderRadius: 14,
              backgroundColor: t.raised,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MessageCircle size={24} color={t.ink} />
          </Tap>
          <Tap
            label="Book Dana"
            style={{
              flex: 1,
              height: 58,
              borderRadius: 14,
              backgroundColor: t.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={21} font={t.display} color={t.onAccent}>
              Book Dana
            </T>
          </Tap>
        </Row>
      }
    >
      <TicketCard t={t}>
        <View
          style={{
            backgroundColor: t.accent,
            height: compact ? 74 : 92,
            alignItems: 'center',
            paddingTop: 12,
          }}
        >
          <View style={{ width: 64, height: 12, borderRadius: 6, backgroundColor: t.bg }} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Row style={{ alignItems: 'flex-end', gap: 14, marginTop: compact ? -36 : -44 }}>
            <View style={{ padding: 4, backgroundColor: t.raised, borderRadius: 16 }}>
              <Portrait who="dana" size={compact ? 92 : 112} bg={t.surface} radius={12} />
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end', paddingBottom: 4 }}>
              <T size={40} line={42} font={t.display} color={t.ink}>
                4.9
              </T>
              <T size={15} line={19} font={t.body} color={t.muted}>
                188 reviews
              </T>
            </View>
          </Row>
          <T heading size={32} line={38} font={t.display} color={t.ink} style={{ marginTop: 8 }}>
            Dana Whitlock
          </T>
          <T size={17} font={t.body} color={t.muted} style={{ marginBottom: 8 }}>
            Yards and snow, 1.2 miles away
          </T>
          {facts.map(([a, b]) => (
            <Row
              key={a}
              style={{
                justifyContent: 'space-between',
                minHeight: compact ? 36 : 42,
                borderTopWidth: 1,
                borderColor: t.line,
              }}
            >
              <T size={16} font={t.body} color={t.muted}>
                {a}
              </T>
              <T size={16} font={t.bodyStrong} color={t.ink}>
                {b}
              </T>
            </Row>
          ))}
        </View>
        <Tear t={t} />
        <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          {work.map(([a, b]) => (
            <Row key={a} style={{ justifyContent: 'space-between', minHeight: 40 }}>
              <T size={17} font={t.bodyStrong} color={t.ink}>
                {a}
              </T>
              <T size={17} font={t.body} color={t.ink}>
                {b}
              </T>
            </Row>
          ))}
        </View>
      </TicketCard>
      <View style={{ paddingHorizontal: 6, marginTop: 18 }}>
        <T size={18} line={26} font={t.body} color={t.ink}>
          “She edged the walk without being asked. The whole street noticed.”
        </T>
        <T size={15} font={t.body} color={t.muted} style={{ marginTop: 4 }}>
          Ruth, mowing, October
        </T>
      </View>
    </Page>
  );
}

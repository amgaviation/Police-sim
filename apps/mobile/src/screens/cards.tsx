import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import CreditCard from 'lucide-react-native/icons/credit-card';
import { useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { extra } from '@/lib/backend';
import { enterCard } from '@/lib/card-sheet';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { cardWords, useCards, type Card } from '@/lib/money';
import { wallet } from '@/lib/wallet';
import { Button, Choice, Choices } from '@/ui/controls';
import { ListRow, Message, More, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page, PageTitle } from './form';

const expires = (card: Card) => `Expires ${card.exp_month}/${String(card.exp_year).slice(-2)}`;

export function CardsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const cards = useCards();
  const { act, busy, problem } = useAct();
  const [removing, setRemoving] = useState<string>();
  if (!gate.joined) {
    return (
      <Page>
        <Message
          title="Sign in to see your cards"
          detail="Cards you save pay for the jobs you book."
          action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  const list = cards.data;
  return (
    <Page
      action={
        list ? (
          <Button
            label={list.length > 0 ? 'Add another card' : 'Add a card'}
            onPress={() => router.push('/card')}
          />
        ) : undefined
      }
    >
      {cards.problem && list ? <StaleNote /> : null}
      <PageTitle
        title="How you pay"
        detail="The card you pick pays for new bookings. It’s charged once the work is done, never before."
      />
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      {!list ? (
        cards.problem ? (
          <Message
            title="We can’t load your cards"
            detail={cards.problem}
            action={{ label: 'Try again', onPress: cards.again }}
          />
        ) : (
          <SkeletonRows count={2} label="Loading your cards" />
        )
      ) : list.length === 0 ? (
        <Text color="muted">
          No cards yet. Add one now and booking takes a single tap. Your card number goes straight
          to our payment provider. We never see it.
        </Text>
      ) : (
        <View>
          {list.map((card) => (
            <View key={card.id}>
              <ListRow
                leading={
                  <CreditCard
                    size={iconSize.control}
                    color={card.chosen ? theme.accent : theme.muted}
                  />
                }
                title={cardWords(card)}
                detail={card.chosen ? `${expires(card)}. Pays for your jobs` : expires(card)}
                label={`${cardWords(card)}, ${expires(card)}${card.chosen ? ', pays for your jobs' : ''}. ${removing === card.id ? 'Close' : 'Change'}`}
                trailing={<More />}
                onPress={() => setRemoving(removing === card.id ? undefined : card.id)}
              />
              {removing === card.id ? (
                <View style={{ gap: space.s, paddingBottom: space.m }}>
                  {card.chosen ? null : (
                    <Button
                      small
                      label="Pay with this one"
                      busy={busy === 'choose'}
                      onPress={() =>
                        void act('choose', () => ask('choose_card', { card: card.id })).then(
                          (ok) => {
                            if (!ok) return;
                            setRemoving(undefined);
                            changed.tell();
                          },
                        )
                      }
                    />
                  )}
                  <Button
                    small
                    kind="danger"
                    label="Remove this card"
                    busy={busy === 'remove'}
                    onPress={() =>
                      void act('remove', () => ask('remove_card', { card: card.id })).then((ok) => {
                        if (!ok) return;
                        setRemoving(undefined);
                        changed.tell();
                      })
                    }
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </Page>
  );
}

const pretend = [
  ['works', 'A card that works'],
  ['other', 'A second card that works'],
  ['declined', 'Turned down by the bank'],
  ['funds', 'Not enough money'],
  ['authenticate', 'Bank asks to confirm'],
] as const;

/** Opens the payment provider's own sheet. Without one, on a developer's computer, offers made-up cards. */
export function AddCardScreen() {
  const router = useRouter();
  const gate = useGate();
  const { act, busy, problem } = useAct();
  const [test, setTest] = useState<string>('works');
  const add = async () => {
    if (!gate.pass()) return;
    const saved = { yes: false };
    const ok = await act('add', async () => {
      const started = await wallet<{
        setup: string;
        secret: string;
        session: string;
        customer: string;
      }>({ do: 'add_card' });
      if (extra.stripe && !(await enterCard(started))) return;
      await wallet({
        do: 'card_added',
        setup: started.setup,
        ...(extra.stripe ? {} : { test }),
      });
      saved.yes = true;
    });
    if (!ok || !saved.yes) return;
    changed.tell();
    if (router.canGoBack()) router.back();
    else router.dismissTo('/cards');
  };
  return (
    <Page
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Saving your card' : extra.stripe ? 'Enter your card' : 'Save this card'}
            busy={Boolean(busy)}
            onPress={() => void add()}
          />
        </>
      }
    >
      <PageTitle
        title="Add a card"
        detail="Nothing is charged now. Your card is held shortly before a job starts and charged when the work is done."
      />
      {extra.stripe ? (
        <Text color="muted">
          Use a card, or {process.env.EXPO_OS === 'ios' ? 'Apple Pay' : 'Google Pay'} if it’s set up
          on this phone. Your card number goes straight to our payment provider. We never see it.
        </Text>
      ) : (
        <>
          <Text color="muted">
            This is a test build. No real card is used and no money moves. Pick how the card should
            behave.
          </Text>
          <Choices label="Test card">
            {pretend.map(([id, label]) => (
              <Choice
                key={id}
                label={label}
                basis={260}
                selected={id === test}
                onPress={() => setTest(id)}
              />
            ))}
          </Choices>
        </>
      )}
    </Page>
  );
}

/** Which card pays, on every screen that commits someone to a price. */
export function PayWith({ cards }: { cards: ReturnType<typeof useCards> }) {
  const theme = useTheme();
  const router = useRouter();
  const card = cards.data?.find((c) => c.chosen);
  if (!cards.data) {
    return cards.problem ? (
      <ListRow
        title="We can’t load your cards"
        detail={`${cards.problem} Tap to try again`}
        label="We can’t load your cards. Try again"
        onPress={cards.again}
      />
    ) : (
      <SkeletonRows count={1} label="Loading your card" />
    );
  }
  return (
    <ListRow
      leading={<CreditCard size={iconSize.control} color={theme.ink} />}
      title={card ? cardWords(card) : 'No card yet'}
      detail={card ? 'Pays for this. Tap to change' : 'Tap to add one'}
      label={card ? `Paying with ${cardWords(card)}. Change it` : 'Add a card'}
      trailing={<More />}
      onPress={() => router.push(card ? '/cards' : '/card')}
    />
  );
}

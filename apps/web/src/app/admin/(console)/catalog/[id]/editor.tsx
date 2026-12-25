'use client';

import { PRICING_TYPES, TRADES } from '@illdoit/shared';
import { useId, useState } from 'react';
import { plain } from '@/lib/words';
import { Change, Field, Pick } from '@/ui/form';

interface Question {
  id: string;
  ask: string;
  type: string;
  options?: string[];
  unit?: string;
  /** What members may have saved that answers it. Kept while the answer stays the same kind. */
  from?: string | undefined;
}
export interface Draft {
  id: string;
  category_id: string;
  name: string;
  synonyms: string[];
  tier: number;
  trade: string | null;
  gate: string | null;
  pricing: string[];
  questions: Question[];
  photos: string[];
  enabled: boolean;
}
const types: [string, string][] = [
  ['one', 'Pick one'],
  ['many', 'Pick any'],
  ['number', 'A number'],
  ['yes_no', 'Yes or no'],
  ['text', 'Their own words'],
];
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
/** Only the parts this type of question has, so old options don't come along. */
const clean = ({ id, ask, type, options, unit, from }: Question) => ({
  id:
    id ||
    ask
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 30),
  ask,
  type,
  ...(type === 'one' || type === 'many' ? { options: options ?? [] } : {}),
  ...(type === 'number' ? { unit: unit ?? '' } : {}),
  ...(from ? { from } : {}),
});

function Lines({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string[];
  onChange: (lines: string[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value.join('\n'));
  return (
    <div className="field">
      <label htmlFor={id}>{label}, one on each line</label>
      <textarea
        id={id}
        rows={Math.max(3, value.length + 1)}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(lines(e.target.value));
        }}
      />
    </div>
  );
}

export function Editor({
  first,
  isNew,
  mayEdit,
  categories,
}: {
  first: Draft;
  isNew: boolean;
  mayEdit: boolean;
  categories: [string, string][];
}) {
  const [draft, setDraft] = useState(first);
  // Rows keep their own key, so taking one out never moves words between boxes.
  const [keys, setKeys] = useState(() => first.questions.map((_, i) => i));
  const set = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));
  const setQuestion = (at: number, part: Partial<Question>) =>
    set({ questions: draft.questions.map((q, i) => (i === at ? { ...q, ...part } : q)) });
  const { trade, gate, questions, ...rest } = draft;
  const fields = JSON.stringify({
    ...rest,
    ...(trade ? { trade } : {}),
    ...(gate ? { gate } : {}),
    questions: questions.map(clean),
  });
  return (
    <Change
      name="service"
      hidden={{ fields }}
      buttons={mayEdit ? [{ label: isNew ? 'Add it' : 'Save changes', kind: 'main' }] : []}
    >
      <div className="row">
        {isNew ? (
          <Field
            label="ID, like wash-windows. It can’t change later"
            name="_id"
            value={draft.id}
            onChange={(e) => set({ id: e.target.value })}
          />
        ) : null}
        <Field
          label="Name"
          name="_name"
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <Pick
          label="Category"
          name="_category"
          options={categories}
          value={draft.category_id}
          onChange={(e) => set({ category_id: e.target.value })}
        />
      </div>
      <div className="row">
        <Pick
          label="Who may do it"
          name="_tier"
          options={[
            ['1', '1: ID check'],
            ['2', '2: ID and background check'],
            ['3', '3: State license too'],
            ['4', '4: Off until a switch turns it on'],
          ]}
          value={String(draft.tier)}
          onChange={(e) => set({ tier: Number(e.target.value) })}
        />
        <Pick
          label="Trade, for licensed work"
          name="_trade"
          options={[['', 'None'], ...TRADES.map((t): [string, string] => [t, plain(t)])]}
          value={trade ?? ''}
          onChange={(e) => set({ trade: e.target.value || null })}
        />
      </div>
      <fieldset>
        <legend>Ways to price it</legend>
        {PRICING_TYPES.map((p) => (
          <label key={p} className="check">
            <input
              type="checkbox"
              checked={draft.pricing.includes(p)}
              onChange={() =>
                set({
                  pricing: draft.pricing.includes(p)
                    ? draft.pricing.filter((x) => x !== p)
                    : [...draft.pricing, p],
                })
              }
            />
            {plain(p)}
          </label>
        ))}
      </fieldset>
      <div className="row">
        <Lines
          label="Other words people search for (3 to 10)"
          value={first.synonyms}
          onChange={(synonyms) => set({ synonyms })}
        />
        <Lines
          label="Photos to ask for (1 to 3)"
          value={first.photos}
          onChange={(photos) => set({ photos })}
        />
      </div>
      <h2>Questions (2 to 5)</h2>
      {questions.map((q, i) => (
        <fieldset key={keys[i]} className="stack">
          <legend>Question {i + 1}</legend>
          <div className="row">
            <Field
              label="Ask"
              name="_ask"
              value={q.ask}
              onChange={(e) => setQuestion(i, { ask: e.target.value })}
            />
            <Pick
              label="Answer"
              name="_type"
              options={types}
              value={q.type}
              onChange={(e) => setQuestion(i, { type: e.target.value, from: undefined })}
            />
            {q.type === 'number' ? (
              <Field
                label="Unit, like windows"
                name="_unit"
                value={q.unit ?? ''}
                onChange={(e) => setQuestion(i, { unit: e.target.value, from: undefined })}
              />
            ) : null}
          </div>
          {q.type === 'one' || q.type === 'many' ? (
            <Lines
              label="Choices (2 to 8)"
              value={q.options ?? []}
              onChange={(options) => setQuestion(i, { options, from: undefined })}
            />
          ) : null}
          <div className="buttons">
            <button
              type="button"
              onClick={() => {
                set({ questions: questions.filter((_, x) => x !== i) });
                setKeys(keys.filter((_, x) => x !== i));
              }}
            >
              Take this question out
            </button>
          </div>
        </fieldset>
      ))}
      <div className="buttons">
        <button
          type="button"
          disabled={questions.length >= 5}
          onClick={() => {
            set({ questions: [...questions, { id: '', ask: '', type: 'one' }] });
            setKeys([...keys, Math.max(-1, ...keys) + 1]);
          }}
        >
          Add a question
        </button>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={() => set({ enabled: !draft.enabled })}
        />
        People can find and book it
      </label>
    </Change>
  );
}

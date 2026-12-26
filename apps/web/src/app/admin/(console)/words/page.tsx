import { read } from '@/lib/staff';
import { plain } from '@/lib/words';
import { Items } from '@/ui/bits';
import { Change, Field, Pick } from '@/ui/form';

interface Words {
  jobs: { id: number; pattern: string; tier: number; about: string }[];
  messages: { id: number; pattern: string; kind: string; about: string }[];
}
const tiers: [string, string][] = [
  ['2', 'Needs a background check'],
  ['3', 'Needs a license'],
  ['4', 'Off until switched on'],
  ['5', 'Never allowed'],
];
const kinds: [string, string][] = [
  ['payment', 'Warn about paying outside'],
  ['abuse', 'Don’t send it'],
];

export default async function WordsPage() {
  const { jobs, messages } = await read<Words>('staff_words');
  const lists = [
    {
      title: 'In job posts',
      about: 'A post with one of these is held for a person.',
      jobs: 'yes',
      options: tiers,
      rows: jobs.map((r) => ({ ...r, says: String(r.tier) })),
    },
    {
      title: 'In messages',
      about: 'These act right away, with nobody in between.',
      jobs: 'no',
      options: kinds,
      rows: messages.map((r) => ({ ...r, says: r.kind })),
    },
  ];
  return (
    <>
      <h1>Word lists</h1>
      <p>
        These are patterns, not plain words: <code>lock ?pick</code> matches “lockpick” and “lock
        pick”. One that matches ordinary posts is refused.
      </p>
      {lists.map((list) => (
        <section key={list.title}>
          <h2>{list.title}</h2>
          <p>{list.about}</p>
          <Items of={[...list.rows, { id: 0, pattern: '', says: '', about: '' }]} none="">
            {(r) => (
              <Change
                row
                name="words"
                hidden={{ jobs: list.jobs, ...(r.id ? { id: r.id } : {}) }}
                buttons={r.id ? [{ label: 'Save' }] : [{ label: 'Add it', kind: 'main' }]}
              >
                <Field
                  label={r.id ? 'Pattern' : 'New pattern'}
                  name="pattern"
                  defaultValue={r.pattern}
                />
                <Pick
                  label="What it does"
                  name="says"
                  defaultValue={r.says}
                  options={r.id ? [...list.options, ['', 'Take it off the list']] : list.options}
                />
                <Field label="Why it’s here" name="about" defaultValue={plain(r.about)} />
              </Change>
            )}
          </Items>
        </section>
      ))}
    </>
  );
}

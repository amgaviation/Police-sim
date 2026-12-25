import { may, read } from '@/lib/staff';
import { plain } from '@/lib/words';
import { Items } from '@/ui/bits';
import { Change, Field, Pick } from '@/ui/form';

interface Settings {
  settings: { key: string; value: string | number; about: string }[];
  flags: { id: number; key: string; state: string | null; zip: string | null; enabled: boolean }[];
  switches: string[];
}

export default async function SettingsPage() {
  const { settings, flags, switches } = await read<Settings>('staff_settings');
  const owner = await may('owner');
  return (
    <>
      <section>
        <h1>Settings</h1>
        <p>
          Prices are in cents, and shares are in basis points: 1500 is 15%. A new rate applies to
          jobs booked after you save. Jobs already booked keep theirs.
        </p>
        <Items of={settings.map((s) => ({ ...s, id: s.key }))} none="None.">
          {(s) => (
            <Change row name="setting" hidden={{ id: s.key }} buttons={[{ label: 'Save' }]}>
              <Field
                label={`${plain(s.key)}. ${s.about}`}
                name="value"
                defaultValue={s.value}
                required
              />
            </Change>
          )}
        </Items>
      </section>
      <section>
        <h2>Switches</h2>
        <p>
          Turns a category or feature on or off everywhere, in a state, or in a ZIP code. The
          smallest place wins.
        </p>
        <Items of={flags.map((f, i) => ({ ...f, id: i }))} none="Nothing is switched.">
          {(f) => (
            <div className="head">
              <p>
                <strong>{plain(f.key)}</strong>: {f.enabled ? 'on' : 'off'}{' '}
                {f.zip ? `in ${f.zip}, ${f.state ?? ''}` : f.state ? `in ${f.state}` : 'everywhere'}
              </p>
              {owner ? (
                <Change
                  name="flag"
                  hidden={{ id: f.key, state: f.state ?? '', zip: f.zip ?? '' }}
                  buttons={[
                    f.enabled
                      ? { label: 'Turn off', name: 'on', value: 'no' }
                      : { label: 'Turn on', name: 'on', value: 'yes' },
                    { label: 'Remove this switch', name: 'on', value: 'remove' },
                  ]}
                />
              ) : null}
            </div>
          )}
        </Items>
        {owner ? (
          <Change
            name="flag"
            buttons={[
              { label: 'Turn on', name: 'on', value: 'yes', kind: 'main' },
              { label: 'Turn off', name: 'on', value: 'no' },
            ]}
          >
            <div className="row">
              <Pick
                label="What"
                name="id"
                options={switches.toSorted().map((s) => [s, plain(s)])}
              />
              <Field label="State (empty for everywhere)" name="state" maxLength={2} />
              <Field label="ZIP code (optional)" name="zip" inputMode="numeric" pattern="\d{5}" />
            </div>
          </Change>
        ) : (
          <p className="muted">Only an owner can change switches.</p>
        )}
      </section>
    </>
  );
}

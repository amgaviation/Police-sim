'use server';

import { serviceSchema } from '@illdoit/shared/catalog-schema';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { staff } from '@/lib/backend';
import { keepReason, type FunctionName } from '@/lib/staff';
import { refusal } from '@/lib/words';

export interface Answer {
  problem?: string;
  done?: string;
}

class Wrong extends Error {}
const text = (f: FormData, name: string) => {
  const value = f.get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const maybe = (f: FormData, name: string) => text(f, name) || null;
const yes = (f: FormData, name: string) => text(f, name) === 'yes';
const whole = (f: FormData, name: string) => {
  if (!/^\d{1,9}$/.test(text(f, name))) throw new Wrong('That needs a whole number.');
  return Number(text(f, name));
};
/** "12.50" as 1250 cents, without going through a fraction. */
const cents = (f: FormData, name: string) => {
  const [, dollars, rest = ''] =
    /^\$?(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text(f, name).replaceAll(',', '')) ?? [];
  if (dollars === undefined) throw new Wrong('Enter an amount like 25 or 25.50.');
  return Number(dollars) * 100 + Number(rest.padEnd(2, '0'));
};
function service(f: FormData) {
  let given: unknown;
  try {
    given = JSON.parse(text(f, 'fields'));
  } catch {
    throw new Wrong('Refresh the page and try again.');
  }
  const { enabled, category_id, ...rest } = given as Record<string, unknown>;
  const checked = serviceSchema.safeParse(rest);
  if (!checked.success) {
    const [first] = checked.error.issues;
    throw new Wrong(`${first?.path.join(', ') || 'Service'}: ${first?.message ?? 'not right'}`);
  }
  return {
    service: checked.data.id,
    fields: { ...checked.data, enabled: enabled === true, category_id },
  };
}

type Command = [FunctionName, (f: FormData) => object, string];
/** Everything the console can change. Each database function checks the role again and writes down who did it. */
const commands: Record<string, Command> = {
  close_concern: [
    'close_concern',
    (f) => ({ concern: whole(f, 'id'), note: text(f, 'note') }),
    'Closed.',
  ],
  suspend: [
    'suspend_member',
    (f) => ({ member: text(f, 'id'), note: text(f, 'note') }),
    'Suspended.',
  ],
  restore: [
    'restore_member',
    (f) => ({ member: text(f, 'id'), note: text(f, 'note') }),
    'Restored.',
  ],
  check: [
    'decide_check',
    (f) => ({
      member: text(f, 'id'),
      of_kind: text(f, 'kind'),
      pass: yes(f, 'pass'),
      note: text(f, 'note'),
    }),
    'Decided.',
  ],
  license: [
    'decide_license',
    (f) => ({
      license: text(f, 'id'),
      approve: yes(f, 'approve'),
      problem: yes(f, 'approve') ? null : maybe(f, 'problem'),
      note: text(f, 'note'),
    }),
    'Decided.',
  ],
  add_rule: [
    'save_rule',
    (f) => {
      if (!/^https:\/\/[^\s]+$/.test(text(f, 'url')))
        throw new Wrong('The link has to start with https://');
      return {
        in_state: text(f, 'state').toUpperCase(),
        of_trade: text(f, 'trade'),
        service: maybe(f, 'service'),
        required: yes(f, 'required'),
        name: text(f, 'name'),
        url: text(f, 'url'),
      };
    },
    'Added as unconfirmed.',
  ],
  rule: [
    'decide_rule',
    (f) => ({ rule: whole(f, 'id'), approve: yes(f, 'approve'), read_source: yes(f, 'read') }),
    'Decided.',
  ],
  held: [
    'decide_held',
    (f) => ({
      job: text(f, 'id'),
      release: yes(f, 'release'),
      job_tier: maybe(f, 'tier') ? whole(f, 'tier') : null,
      job_trade: maybe(f, 'trade'),
      note: maybe(f, 'note'),
    }),
    'Decided.',
  ],
  dispute: [
    'decide_dispute',
    (f) => ({ job: text(f, 'id'), back: cents(f, 'back'), note: text(f, 'note') }),
    'Settled.',
  ],
  refund: [
    'refund_payment',
    (f) => ({ payment: text(f, 'id'), back: cents(f, 'back'), note: text(f, 'note') }),
    'Refund on its way.',
  ],
  approval: [
    'decide_approval',
    (f) => ({ approval: text(f, 'id'), approve: yes(f, 'approve') }),
    'Decided.',
  ],
  retry_money: ['retry_money', (f) => ({ op: text(f, 'id') }), 'Trying again.'],
  retry_refund: ['retry_refund', (f) => ({ refund: text(f, 'id') }), 'Trying again.'],
  photo: [
    'decide_photo',
    (f) => ({ photo: text(f, 'id'), show: yes(f, 'show'), note: text(f, 'note') }),
    'Decided.',
  ],
  review: [
    'remove_review',
    (f) => ({
      job: text(f, 'id'),
      about: text(f, 'about'),
      rule: maybe(f, 'rule'),
      note: text(f, 'note'),
    }),
    'The words are gone. The stars stay.',
  ],
  held_review: [
    'decide_review',
    (f) => ({
      job: text(f, 'id'),
      author: text(f, 'author'),
      show: yes(f, 'show'),
      note: text(f, 'note'),
      ...(text(f, 'rule') ? { rule: text(f, 'rule') } : {}),
    }),
    'Decided.',
  ],
  take_down_job: [
    'take_down_job',
    (f) => ({ job: text(f, 'id'), note: text(f, 'note') }),
    'Taken down.',
  ],
  take_down_words: [
    'take_down_words',
    (f) => ({ what: text(f, 'what'), id: text(f, 'id'), note: text(f, 'note') }),
    'Taken down, and we emailed them.',
  ],
  setting: ['save_setting', (f) => ({ name: text(f, 'id'), now_is: text(f, 'value') }), 'Saved.'],
  flag: [
    'save_flag',
    (f) => ({
      name: text(f, 'id'),
      in_state: maybe(f, 'state')?.toUpperCase() ?? null,
      in_zip: maybe(f, 'zip'),
      on_now: text(f, 'on') === 'remove' ? null : yes(f, 'on'),
    }),
    'Saved.',
  ],
  service: ['save_service', service, 'Saved.'],
  category: [
    'save_category',
    (f) => ({
      category: text(f, 'id'),
      name: text(f, 'name'),
      place: whole(f, 'place'),
      enabled: yes(f, 'enabled'),
    }),
    'Saved.',
  ],
  words: [
    'save_words',
    (f) => ({
      for_jobs: yes(f, 'jobs'),
      old_id: maybe(f, 'id') ? whole(f, 'id') : null,
      pattern: maybe(f, 'pattern'),
      says: maybe(f, 'says'),
      about: maybe(f, 'about'),
    }),
    'Saved.',
  ],
  team: [
    'save_staff',
    (f) => ({ member_email: text(f, 'email'), role: text(f, 'role'), on_team: yes(f, 'on') }),
    'Saved.',
  ],
};

export async function change(_: Answer, form: FormData): Promise<Answer> {
  const name = text(form, 'do');
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command) return { problem: refusal('') };
  const [fn, args, done] = command;
  try {
    const client = await staff();
    const { data, error } = await client.rpc(fn, args(form) as never);
    if (error) return { problem: refusal(error.message) };
    revalidatePath('/admin', 'layout');
    return {
      done: (data as unknown) === 'waiting' ? 'Sent. A second person has to approve it.' : done,
    };
  } catch (error) {
    if (error instanceof Wrong) return { problem: error.message };
    throw error;
  }
}

export async function openRecord(_: Answer, form: FormData): Promise<Answer> {
  const why = text(form, 'why');
  const id = text(form, 'id');
  if (why.length < 10) return { problem: refusal('reason_required') };
  if (!/^[0-9a-f-]{36}$/.test(id)) return { problem: refusal('not_found') };
  await keepReason(id, why.slice(0, 300));
  revalidatePath('/admin', 'layout');
  return {};
}

export async function signOut() {
  await (await staff()).auth.signOut({ scope: 'local' });
  redirect('/admin/sign-in');
}

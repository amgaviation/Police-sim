/**
 * Runs the staff functions over HTTP with a real second factor. Database tests can't catch everything here:
 * the API adds rules of its own, such as refusing an update that names no rows.
 */
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { call, join, pass, rpc, sql, works, type Json } from './local.ts';

/** What an authenticator app would show now. */
function code(secret: string) {
  const bits = Array.from(secret)
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(step).digest();
  const from = (hash[19] ?? 0) & 15;
  return String((hash.readUInt32BE(from) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const email = `staff-${Date.now()}@example.com`;
const first = await join(email);
assert.equal((await rpc(first, 'staff_home', {})).status, 403);
sql(`insert into private.staff (user_id, role) values ('${first.id}', 'owner')`);
assert.equal((await rpc(first, 'staff_home', {})).status, 403);
pass('being on the team is not enough without a second factor');

await works(first, 'allow_contact_change', {});
const { body: factor } = await call('/auth/v1/factors', {
  token: first.token,
  body: { factor_type: 'totp', friendly_name: 'test' },
});
const path = `/auth/v1/factors/${String(factor['id'])}`;
const { body: challenge } = await call(`${path}/challenge`, { token: first.token });
const { body: session } = await call(`${path}/verify`, {
  token: first.token,
  body: {
    challenge_id: challenge['id'] as string,
    code: code((factor['totp'] as { secret: string }).secret),
  },
});
const owner = { id: first.id, token: session['access_token'] as string };
assert(owner.token, JSON.stringify(session));

const reads: [string, Json][] = [
  ['staff_home', {}],
  ['staff_concerns', {}],
  ['staff_find_members', { query: 'demo' }],
  ['staff_checks', {}],
  ['staff_licenses', {}],
  ['staff_rules', {}],
  ['staff_jobs', {}],
  ['staff_money', {}],
  ['staff_settings', {}],
  ['staff_catalog', { query: 'mow' }],
  ['staff_words', {}],
  ['staff_team', {}],
  ['staff_audit', {}],
];
for (const [name, args] of reads) await works(owner, name, args);
pass('an owner with a second factor opens every page of the console');

const before = sql('select count(*) from private.audit_log');
const rule = (await works(owner, 'save_rule', {
  in_state: 'WY',
  of_trade: 'electrical',
  service: null,
  required: true,
  name: 'Test only',
  url: 'https://example.gov/test',
})) as number;
await works(owner, 'decide_rule', { rule, approve: true, read_source: true });
await works(owner, 'save_flag', { name: 'childcare', in_state: 'WY', in_zip: null, on_now: true });
await works(owner, 'save_flag', { name: 'childcare', in_state: 'WY', in_zip: null, on_now: null });
const { services } = (await works(owner, 'staff_catalog', { query: 'mow-lawn' })) as {
  services: (Json & { id: string })[];
};
const mow = services.find((s) => s.id === 'mow-lawn');
assert(mow);
await works(owner, 'save_service', { service: 'mow-lawn', fields: { ...mow, tier: 2 } });
await works(owner, 'save_service', { service: 'mow-lawn', fields: mow });
await works(owner, 'save_setting', { name: 'tip_days', now_is: '30' });
assert(Number(sql('select count(*) from private.audit_log')) >= Number(before) + 7);
pass('rules, switches, services, and settings save, and each change is written down');

const member = await join(`staff-member-${Date.now()}@example.com`);
const says = randomUUID();
sql(`update auth.users set phone = '1555' || right(translate(id::text, '-abcdef', ''), 7), phone_confirmed_at = now() where id = '${member.id}';
  update profiles set display_name = 'Test Person' where user_id = '${member.id}';
  insert into worker_profiles (user_id, state, zip, about) values ('${member.id}', 'MI', '48220', 'Something we do not allow');
  insert into private.check_runs (ref, user_id, kind, state) values ('${says}', '${member.id}', 'background', 'review');
  insert into verifications (user_id, kind, status, problem) values ('${member.id}', 'background', 'review', 'unsure')`);
const settle = {
  member: member.id,
  of_kind: 'background',
  pass: true,
  note: 'Same person, new surname',
};
assert((await rpc(member, 'decide_check', settle)).status >= 400);
await works(owner, 'decide_check', settle);
assert.equal(sql(`select status from verifications where user_id = '${member.id}'`), 'passed');
await works(owner, 'take_down_words', { what: 'about', id: member.id, note: 'Breaks our rules' });
assert.equal(sql(`select about from worker_profiles where user_id = '${member.id}'`), '');
await works(owner, 'suspend_member', { member: member.id, note: 'Trying it out here' });
await works(owner, 'restore_member', { member: member.id, note: 'Trying it out here' });
assert(
  (await rpc(owner, 'suspend_member', { member: owner.id, note: 'Trying it out' })).status >= 400,
);
pass('staff settle a check, take words down, and suspend, but not on their own account');

sql(
  `delete from license_rules where id = ${rule}; delete from private.staff where user_id = '${first.id}'`,
);

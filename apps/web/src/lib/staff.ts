import 'server-only';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Database } from '@illdoit/shared';
import { staff } from './backend';

type Functions = Database['public']['Functions'];
export type FunctionName = keyof Functions;

export const myRoles = cache(async () => {
  const { data } = await (await staff()).rpc('my_staff_roles');
  return data ?? [];
});
export const may = async (role: 'trust' | 'finance' | 'support' | 'owner') => {
  const roles = await myRoles();
  return roles.includes(role) || roles.includes('owner');
};

/** Reads something for a page. The database decides who may; without a fresh second factor it's back to sign-in. */
export async function read<T>(name: FunctionName, args: object = {}): Promise<T> {
  const client = await staff();
  const { data, error } = await client.rpc(name, args as never);
  if (!error) return data as T;
  if (error.code === '42501') redirect('/admin/sign-in');
  throw new Error(`${name}: ${error.code}`);
}

const reasonFor = (id: string) => `why-${id}`;
/** Why this person is opening a record, asked once and kept for 15 minutes. */
export const reasonGiven = async (id: string) => (await cookies()).get(reasonFor(id))?.value;
export async function keepReason(id: string, why: string) {
  (await cookies()).set(reasonFor(id), why, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/admin',
    maxAge: 900,
  });
}

export interface Person {
  id: string;
  name: string | null;
  status: string;
}

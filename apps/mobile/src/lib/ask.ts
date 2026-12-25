import type { Database } from '@illdoit/shared';
import { backend } from './backend';

type Functions = Database['public']['Functions'];
type Args<N extends keyof Functions> = Functions[N]['Args'];

/** Calls a server function and throws its error. The generated types leave out that arguments can be null. */
export async function ask<N extends keyof Functions>(
  name: N,
  ...[args]: Args<N> extends Record<PropertyKey, never>
    ? []
    : [{ [K in keyof Args<N>]: Args<N>[K] | null }]
): Promise<Functions[N]['Returns']> {
  const { data, error } = await backend.rpc(name, args as Args<N>);
  if (error) throw error;
  return data;
}

/** The rows of a query, or its error thrown. */
export async function rows<T>(
  query: PromiseLike<{ data: T; error: unknown }>,
): Promise<NonNullable<T>> {
  const { data, error } = await query;
  // A database error is a plain object that `explain` knows how to read.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  if (error) throw error;
  return data as NonNullable<T>;
}

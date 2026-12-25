// Finds front doors on the map, once someone is on their way there. Woken by the database: see 20261225120000_neighbors.sql.
import { places } from '../../../packages/shared/src/server/places.ts';
import { must, providers, server, store } from '../_shared/server.ts';

const map = places(providers, store);

Deno.serve(async (request) => {
  const sender_key = request.headers.get('x-sender-key') ?? '';
  try {
    const doors = (await must(server.rpc('claim_doors', { sender_key }))) ?? [];
    await Promise.all(
      doors.map(async ({ job, ...street }) => {
        try {
          const point = await map.find(street);
          if (point) await must(server.rpc('note_door', { job, ...point }));
        } catch (error) {
          // Without a pin the customer still sees how it is going. It is tried again on the next wake.
          console.error(`Place for ${job}: ${error instanceof Error ? error.message : 'Unknown'}`);
        }
      }),
    );
    return Response.json({ done: doors.length });
  } catch (error) {
    if ((error as { code?: string }).code === '42501') return new Response(null, { status: 403 });
    console.error(error);
    return new Response(null, { status: 500 });
  }
});

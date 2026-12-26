// Reads the forecast for ZIP codes that have weather plans. Woken by the database: see 20261225110000_plans.sql.
import type { Json } from '../../../packages/shared/src/database.ts';
import { weather } from '../../../packages/shared/src/server/weather.ts';
import { env, must, providers, server, store } from '../_shared/server.ts';

const sky = weather(providers, env, store);

Deno.serve(async (request) => {
  const sender_key = request.headers.get('x-sender-key') ?? '';
  const stop = Date.now() + 40_000;
  let done = 0;
  try {
    for (;;) {
      const spots = await must(server.rpc('claim_weather', { sender_key }));
      if (!spots?.length || Date.now() > stop) break;
      // A few at a time, so the service is never asked for forty places at once.
      for (let i = 0; i < spots.length; i += 5) {
        await Promise.all(
          spots.slice(i, i + 5).map(async (spot) => {
            try {
              const { grid, issued, hours } = await sky.read(spot);
              await must(
                server.rpc('note_weather', {
                  zip: spot.zip,
                  grid,
                  issued,
                  hours: hours as unknown as Json,
                }),
              );
            } catch (error) {
              const problem = error instanceof Error ? error.message : 'Unknown problem';
              console.error(`Weather for ${spot.zip}: ${problem}`);
              await server.rpc('note_weather', {
                zip: spot.zip,
                grid: '',
                issued: new Date(0).toISOString(),
                hours: [],
                problem,
              });
            }
          }),
        );
      }
      done += spots.length;
    }
    // Each call is its own transaction, so one slow storm never undoes the forecast.
    while (Date.now() < stop + 20_000 && (await must(server.rpc('watch_storms', { sender_key }))));
    return Response.json({ done });
  } catch (error) {
    if ((error as { code?: string }).code === '42501') return new Response(null, { status: 403 });
    console.error(error);
    return new Response(null, { status: 500 });
  }
});

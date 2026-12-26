import { identity } from '@illdoit/shared';

export const dynamic = 'force-dynamic';

/** Tells iPhones that invite links on this website open our app. Apple reads it when the app is installed. */
export function GET() {
  const team = process.env['APPLE_TEAM_ID'];
  if (!team) return new Response(null, { status: 404 });
  return Response.json({
    applinks: {
      details: [{ appIDs: [`${team}.${identity.bundleId}`], components: [{ '/': '/join/*' }] }],
    },
  });
}

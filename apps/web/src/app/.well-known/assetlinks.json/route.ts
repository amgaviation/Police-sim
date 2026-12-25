import { identity } from '@illdoit/shared';

export const dynamic = 'force-dynamic';

/** The same for Android. The fingerprints are in the Play Console, under App signing. */
export function GET() {
  const prints = process.env['ANDROID_CERT_SHA256']
    ?.split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!prints?.length) return new Response(null, { status: 404 });
  return Response.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: identity.bundleId,
        sha256_cert_fingerprints: prints,
      },
    },
  ]);
}

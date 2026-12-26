import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { requireNamedRelease, resolveReleaseConfig } from '../providers.ts';

/**
 * Called by each app's build config. Loads the one .env file at the repository root
 * (variables already set win), then refuses an unsafe release configuration.
 * appDirectory is the app's own folder, two levels below the root.
 */
export function loadReleaseConfig(appDirectory: string) {
  // Checked before .env loads: a leftover local file must not name a release for you.
  requireNamedRelease(process.env);
  const file = join(appDirectory, '..', '..', '.env');
  if (existsSync(file)) loadEnvFile(file);
  return resolveReleaseConfig(process.env);
}

/**
 * Writes the starting catalog migration from packages/shared/catalog.
 * After launch the database is the source of truth and admins edit it there, so this file is
 * frozen: change a shipped catalog with a new migration instead.
 */
import { writeFileSync } from 'node:fs';
import { catalogProblems } from '../src/catalog.ts';
import { catalogSql } from '../src/node/catalog-sql.ts';
import { readCatalog } from '../src/node/catalog.ts';

const categories = readCatalog();
const problems = catalogProblems(categories);
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
writeFileSync(
  new URL('../../../supabase/migrations/20261225020000_catalog.sql', import.meta.url),
  catalogSql(categories),
);
console.log(
  `${String(categories.length)} categories, ${String(categories.flatMap((c) => c.services).length)} services`,
);

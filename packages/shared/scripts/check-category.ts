/** Checks the named category files alone: node scripts/check-category.ts snow-ice.json */
import { readFileSync } from 'node:fs';
import { catalogProblems } from '../src/catalog.ts';
import { categorySchema } from '../src/catalog-schema.ts';

for (const file of process.argv.slice(2)) {
  const parsed = categorySchema.safeParse(
    JSON.parse(readFileSync(new URL(`../catalog/${file}`, import.meta.url), 'utf8')),
  );
  if (!parsed.success) {
    console.log(file, parsed.error.issues.slice(0, 10));
    process.exitCode = 1;
    continue;
  }
  const problems = catalogProblems([parsed.data]).filter((p) => !p.startsWith('Only '));
  if (problems.length > 0) process.exitCode = 1;
  console.log(file, parsed.data.services.length, problems);
}

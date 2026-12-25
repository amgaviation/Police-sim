import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogProblems, nameKey, type Category } from './catalog.ts';
import { categorySchema } from './catalog-schema.ts';
import { catalogSql } from './node/catalog-sql.ts';
import { readCatalog } from './node/catalog.ts';

const catalog = readCatalog();

describe('catalog', () => {
  it('has at least 28 categories and 600 distinct services, with no problems', () => {
    expect(catalogProblems(catalog)).toEqual([]);
  });

  it('matches the migration that ships it', () => {
    const shipped = readFileSync(
      new URL('../../../supabase/migrations/20261225020000_catalog.sql', import.meta.url),
      'utf8',
    );
    expect(shipped).toBe(catalogSql(catalog));
  });

  it('gates every childcare and senior service', () => {
    const gated = catalog.filter((c) => c.id === 'childcare' || c.id === 'senior-help');
    expect(gated).toHaveLength(2);
    expect(gated.flatMap((c) => c.services).every((s) => s.tier === 4)).toBe(true);
  });

  it('gates work that drives people', () => {
    const driving = catalog
      .flatMap((c) => c.services)
      .filter((s) => s.gate === 'passenger-transport')
      .map((s) => s.id);
    expect(driving).toEqual(expect.arrayContaining(['school-pickup', 'drive-kids-to-activities']));
  });

  it('keeps licensed trades in the licensed tier', () => {
    const trades = ['plumbing', 'electrical', 'locks-security'];
    const loose = catalog
      .filter((c) => trades.includes(c.id))
      .flatMap((c) => c.services)
      .filter((s) => s.tier !== 3)
      .map((s) => s.id);
    expect(loose).toEqual(['program-garage-remote']);
  });

  it('never asks for contact details, secrets, or health information', () => {
    const asked = catalog
      .flatMap((c) => c.services)
      .flatMap((s) => s.questions.map((q) => `${s.id}: ${q.ask}`));
    expect(
      asked.filter((q) =>
        /phone number|email address|street address|password|passcode|alarm code|license plate|\bvin\b|medical|medication|diagnos(ed|is)|disabilit/i.test(
          q,
        ),
      ),
    ).toEqual([]);
  });
});

describe('catalog checks', () => {
  const [first] = catalog;
  const copy = () => structuredClone(first) as Category;

  it('catches the same job worded twice', () => {
    expect(nameKey('Clean the gutters')).toBe(nameKey('Gutter cleaning'));
    const twice = copy();
    const [service] = twice.services;
    if (!service) throw new Error('empty category');
    twice.services.push({ ...service, id: 'another-id' });
    expect(catalogProblems([twice]).join()).toContain('Near-duplicate name');
  });

  it('refuses a licensed service with no trade', () => {
    const bad = copy();
    const [service] = bad.services;
    if (!service) throw new Error('empty category');
    service.tier = 3;
    delete service.trade;
    expect(categorySchema.safeParse(bad).success).toBe(false);
  });
});

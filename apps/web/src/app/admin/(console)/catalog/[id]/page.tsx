import { notFound } from 'next/navigation';
import { may, read } from '@/lib/staff';
import type { Catalog } from '../page';
import { Editor, type Draft } from './editor';

export default async function ServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ in?: string }>;
}) {
  const { id } = await params;
  const { categories, services } = await read<Catalog>('staff_catalog', { query: id });
  const found = services.find((s) => s.id === id);
  if (!found && id !== 'new') notFound();
  const first: Draft = {
    id: found?.id ?? '',
    category_id: found?.category_id ?? (await searchParams).in ?? categories[0]?.id ?? '',
    name: found?.name ?? '',
    synonyms: found?.synonyms ?? [],
    tier: found?.tier ?? 1,
    trade: found?.trade ?? null,
    gate: found?.gate ?? null,
    pricing: found?.pricing ?? ['fixed', 'offers'],
    questions: (found?.questions ?? []) as Draft['questions'],
    photos: found?.photos ?? [],
    enabled: found?.enabled ?? true,
  };
  return (
    <section>
      <h1>{found?.name ?? 'Add a service'}</h1>
      <Editor
        key={JSON.stringify(first)}
        first={first}
        isNew={!found}
        mayEdit={await may('trust')}
        categories={categories.map((c) => [c.id, c.name])}
      />
    </section>
  );
}

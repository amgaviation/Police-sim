import { Stack, useRouter } from 'expo-router';
import { View } from 'react-native';
import { rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { useLoad } from '@/lib/load';
import { ListRow, More, Message, SkeletonRows } from '@/ui/surfaces';
import { Page, PageTitle } from './form';

/** Every category on offer, then the services inside one. */
export function BrowseScreen({ category }: { category?: string }) {
  const router = useRouter();
  const more = <More />;
  const list = useLoad(category ? `category:${category}` : 'categories', () =>
    category
      ? rows(backend.from('services').select('id, name').eq('category_id', category).order('name'))
      : rows(backend.from('categories').select('id, name').order('name')),
  );
  const title = useLoad(category ? `category-name:${category}` : null, () =>
    rows(
      backend
        .from('categories')
        .select('name')
        .eq('id', category ?? ''),
    ),
  );
  const name = title.data?.[0]?.name;
  return (
    <Page>
      <Stack.Screen options={{ title: '' }} />
      <PageTitle
        title={category ? (name ?? 'Jobs') : 'What kind of job?'}
        detail={category ? undefined : 'Pick a group, or describe the job in your own words.'}
      />
      {list.problem && !list.data ? (
        <Message
          announce
          title="We can’t load the list"
          detail={list.problem}
          action={{ label: 'Try again', onPress: list.again }}
        />
      ) : !list.data ? (
        <SkeletonRows count={8} label="Loading the list" />
      ) : (
        <View>
          {list.data.map((it) => (
            <ListRow
              key={it.id}
              title={it.name}
              label={it.name}
              trailing={more}
              onPress={() =>
                category
                  ? router.push({ pathname: '/service/[id]', params: { id: it.id } })
                  : router.push({ pathname: '/browse/[id]', params: { id: it.id } })
              }
            />
          ))}
          <ListRow
            title="Something else"
            detail="Describe it in your own words"
            label="Something else. Describe it in your own words"
            trailing={more}
            onPress={() =>
              router.push({ pathname: '/post/[service]', params: { service: 'other' } })
            }
          />
        </View>
      )}
    </Page>
  );
}

import { useState, type ReactNode } from 'react';
import { Button } from './controls';

/** The first few of a long list, and a button for the next ones. A screen never draws hundreds of rows to show ten. */
export function useSome<T>(all: T[], first = 30): [T[], ReactNode] {
  const [shown, setShown] = useState(first);
  const left = all.length - shown;
  return [
    all.slice(0, shown),
    left > 0 ? (
      <Button
        small
        kind="secondary"
        label={left <= 30 ? `Show ${left} more` : 'Show 30 more'}
        onPress={() => setShown(shown + 30)}
      />
    ) : null,
  ];
}

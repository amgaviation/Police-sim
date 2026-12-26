'use client';

import { useEffect, useRef } from 'react';

interface Turnstile {
  render: (where: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
    /** There when the app shows this page. */
    ReactNativeWebView?: { postMessage: (text: string) => void };
  }
}
const from = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<void> | undefined;
/** Loaded only where it is used. Our own script may load others: see src/proxy.ts. */
const load = () =>
  (loading ??= new Promise<void>((done, fail) => {
    const script = document.createElement('script');
    script.src = from;
    script.onload = () => {
      done();
    };
    script.onerror = () => {
      loading = undefined;
      script.remove();
      fail(new Error('blocked'));
    };
    document.head.append(script);
  }));

/**
 * Cloudflare's check that a person is here. Inside a form it adds its own hidden field with the proof.
 * Shows nothing unless it needs someone to act. Each proof works once, so `after` (the form's last answer) asks for another.
 */
export function Human({
  siteKey,
  after,
  onAnswer,
}: {
  siteKey: string | null;
  after?: unknown;
  onAnswer?: (token: string | null) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const id = useRef<string>(undefined);
  const tell = useRef(onAnswer);
  useEffect(() => {
    tell.current = onAnswer;
  }, [onAnswer]);
  useEffect(() => {
    if (!siteKey) return;
    let gone = false;
    load().then(
      () => {
        if (gone || !place.current || !window.turnstile) return;
        id.current = window.turnstile.render(place.current, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          theme: 'auto',
          callback: (token: string) => tell.current?.(token),
          'error-callback': () => {
            tell.current?.(null);
            return true;
          },
        });
      },
      () => tell.current?.(null),
    );
    return () => {
      gone = true;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = undefined;
    };
  }, [siteKey]);
  useEffect(() => {
    if (after && id.current) window.turnstile?.reset(id.current);
  }, [after]);
  return siteKey ? <div ref={place} /> : null;
}

/** The whole page the app opens. It hands the proof back and keeps nothing. */
export function HumanForApp({ siteKey }: { siteKey: string | null }) {
  return (
    <Human
      siteKey={siteKey}
      onAnswer={(token) => window.ReactNativeWebView?.postMessage(token ?? '')}
    />
  );
}

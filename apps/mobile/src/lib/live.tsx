import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { backend } from './backend';
import { ask, rows } from './ask';
import { accountChanged, changed, spotMoved } from './changes';
import { provePhone } from './phone-proof';
import { registerPhone } from './notify';
import { useSaved } from './saved';
import { useSession } from './session';

/** Listens to the member's own channel. A message says only that something changed, never what. */
export function Live() {
  const { session } = useSession();
  const id = session.state === 'member' ? session.member.id : null;
  useEffect(() => {
    if (!id) return;
    const channel = backend
      .channel(`member:${id}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, (message) => {
        const about = (message['payload'] as { about?: string } | undefined)?.about;
        if (about === 'spot') {
          spotMoved.tell();
          return;
        }
        if (about === 'account') accountChanged.tell();
        changed.tell();
      });
    let current = true;
    void backend.realtime.setAuth().then(() => {
      // Joining again after lost signal also counts: anything may have changed meanwhile.
      if (current)
        channel.subscribe(
          (status) => status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED && changed.tell(),
        );
    });
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') changed.tell();
    });
    return () => {
      current = false;
      front.remove();
      void backend.removeChannel(channel);
    };
  }, [id]);
  useEffect(() => {
    if (!id) return;
    void registerPhone();
    // Someone may just have turned notifications on in the phone's settings.
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void registerPhone();
    });
    return () => front.remove();
  }, [id]);
  const joined = session.state === 'member' && session.ready;
  const { ready, invite, keepInvite } = useSaved();
  useEffect(() => {
    if (!joined || !ready || !invite) return;
    // From an invite link they opened before joining. One that no longer works is let go quietly.
    ask('use_invite', { code: invite }).then(
      () => {
        keepInvite(null);
        changed.tell();
      },
      (error: unknown) => {
        if ((error as { code?: string }).code) keepInvite(null);
      },
    );
  }, [joined, ready, invite, keepInvite]);
  useEffect(() => {
    if (!id) return;
    // Someone who already works proves each new phone, so a borrowed account gets asked for its owner's face.
    rows(backend.from('worker_profiles').select('status').eq('user_id', id)).then(
      ([worker]) => (worker?.status === 'active' ? provePhone() : undefined),
      () => undefined,
    );
  }, [id]);
  return null;
}

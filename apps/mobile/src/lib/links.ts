/** The screen a notice points at. Only the ones our server names. Anything else opens nothing. */
export function screenFor(link: string) {
  const [, page, a = '', b = ''] = link.split('/');
  switch (page) {
    case 'job':
      return { pathname: '/job/[id]', params: { id: a } } as const;
    case 'plan':
      return { pathname: '/plan/[id]', params: { id: a } } as const;
    case 'chat':
      return { pathname: '/chat/[job]/[worker]', params: { job: a, worker: b } } as const;
    case 'check':
      return { pathname: '/check/[kind]', params: { kind: a } } as const;
    case 'invite':
      return '/invite' as const;
    default:
      return null;
  }
}

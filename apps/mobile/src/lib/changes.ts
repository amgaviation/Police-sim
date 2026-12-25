type Listener = () => void;

function signal() {
  const listeners = new Set<Listener>();
  return {
    tell: () => listeners.forEach((listener) => listener()),
    /** Returns a way to stop listening. */
    on: (listener: Listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
/** Something of this member's changed on the server. */
export const changed = signal();
export const signedOut = signal();

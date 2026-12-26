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
/** Something about the account itself may have changed: its standing, or the terms it is under. */
export const accountChanged = signal();
/** Someone on their way moved. Kept apart, because it happens every few seconds. */
export const spotMoved = signal();
export const signedOut = signal();

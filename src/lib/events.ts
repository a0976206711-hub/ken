type Listener = (payload: string) => void;

const cache = globalThis as unknown as {
  sseListeners?: Set<Listener>;
};

function listeners() {
  cache.sseListeners ??= new Set();
  return cache.sseListeners;
}

export function subscribe(listener: Listener) {
  listeners().add(listener);
  return () => {
    listeners().delete(listener);
  };
}

export function broadcast(event: { type: string; revision: number }) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const listener of listeners()) {
    try {
      listener(payload);
    } catch {
      listeners().delete(listener);
    }
  }
}

export function listenerCount() {
  return listeners().size;
}

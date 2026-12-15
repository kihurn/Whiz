// Finished rounds waiting for the server, and the game each chapter is on. Browser storage is passed in
// so this runs under node. Every storage call may throw (blocked or full): the in-memory copy still counts.
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
type Result<S> = { saved?: S }; // {} = the send failed and will be retried

// The game being played, one per user and chapter. It stays until its save is settled and she leaves Results.
export const activeKey = (userId: string, chapterId: string) => `quiz:${userId}:${chapterId}`;
// How long a settled, finished game may sit in storage and still greet a reload with its Results.
export const STALE_MS = 10 * 60_000;
// `left`: she already left Results before the save settled, so the settled game has nothing left to show.
export function staleGame(game: { saved?: unknown; finishedAt?: number; left?: boolean }, now: number): boolean {
  return game.saved !== undefined && (game.left === true || game.finishedAt === undefined || now - game.finishedAt > STALE_MS);
}

const outboxPrefix = (userId: string) => `quiz-save:${userId}:`;

export function createOutbox<F extends { sessionId: string }, S>(
  store: () => Store,
  // Resolves with what the server said, or throws when it could not be reached.
  save: (finished: F) => Promise<S>,
  // Which game a round belongs to: a chapter for a stage round, a test for a test round.
  slot: (finished: F) => string = finished => (finished as unknown as { chapterId: string }).chapterId,
) {
  const unstored = new Map<string, F>();
  const sending = new Map<string, Promise<void>>();
  const results = new Map<string, Result<S>>();
  const listeners = new Set<() => void>();

  const keep = (key: string, value: unknown) => {
    try {
      if (value === null) store().removeItem(key);
      else store().setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(error);
    }
  };
  const read = <T>(key: string): T | null => {
    try {
      return JSON.parse(store().getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  };
  const waiting = (userId: string) => {
    const keys = new Set([...unstored.keys()].filter(key => key.startsWith(outboxPrefix(userId))));
    try {
      for (let i = 0; i < store().length; i++) {
        const key = store().key(i);
        if (key?.startsWith(outboxPrefix(userId))) keys.add(key);
      }
    } catch {}
    return [...keys];
  };
  const publish = (id: string, result: Result<S>) => {
    results.set(id, result);
    listeners.forEach(listener => listener());
  };

  function send(userId: string, key: string) {
    let request = sending.get(key);
    if (!request) {
      const id = key.slice(outboxPrefix(userId).length);
      request = (async () => {
        try {
          const finished = unstored.get(key) ?? read<F>(key);
          if (!finished) return void keep(key, null); // gone or corrupt: nothing to send
          const saved = await save(finished);
          unstored.delete(key);
          keep(key, null);
          // Marks the game so a reload still knows how the save went.
          const gameKey = activeKey(userId, slot(finished));
          const game = read<{ round: { sessionId: string } }>(gameKey);
          if (game?.round.sessionId === id) keep(gameKey, { ...game, saved });
          publish(id, { saved });
        } catch (error) {
          console.error(error);
          publish(id, {});
        }
      })().finally(() => sending.delete(key));
      sending.set(key, request);
    }
    return request;
  }

  return {
    keep,
    read,
    put(userId: string, finished: F) {
      const key = outboxPrefix(userId) + finished.sessionId;
      unstored.set(key, finished);
      keep(key, finished);
    },
    // Sends every waiting round of this user, one request each at a time.
    async sync(userId: string) {
      await Promise.all(waiting(userId).map(key => send(userId, key)));
    },
    // Stable between changes, so useSyncExternalStore can read it.
    result: (sessionId: string) => results.get(sessionId),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

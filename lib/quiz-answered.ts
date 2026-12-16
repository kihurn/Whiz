// Per-stage tracking of answered question IDs in browser storage (oldest first, latest sighting at the end).
// Keeps stage replay strictly unseen-first even offline or across abandoned/restarted rounds.
export type AnsweredStore = {
  getItem: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
};

export const answeredKey = (userId: string, chapterId: string) => `quiz-answered:${userId}:${chapterId}`;

export function readAnsweredIds(store: AnsweredStore, userId: string, chapterId: string): string[] {
  try {
    const raw = JSON.parse(store.getItem(answeredKey(userId, chapterId)) ?? 'null') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function recordAnsweredId(
  store: AnsweredStore,
  userId: string,
  chapterId: string,
  questionId: string,
): string[] {
  const existing = readAnsweredIds(store, userId, chapterId);
  const next = [...existing.filter(id => id !== questionId), questionId];
  try {
    store.setItem?.(answeredKey(userId, chapterId), JSON.stringify(next));
  } catch {
    // Storage blocked or full: still return the updated list for the active state.
  }
  return next;
}

export function mergeSeenIds(serverSeen: readonly string[], localAnswered: readonly string[]): string[] {
  const seen = new Set<string>();
  const combined = [...serverSeen, ...localAnswered];
  const result: string[] = [];
  for (let i = combined.length - 1; i >= 0; i--) {
    const id = combined[i];
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result.reverse();
}

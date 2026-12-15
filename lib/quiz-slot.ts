import { activeKey, type Store } from './quiz-outbox.ts';
import { outcome, type Round } from './round.ts';

// One saved stage quiz per learner: the unfinished game with answers in it. Games are kept by the outbox
// under activeKey (quiz:<user>:<chapter>); a test lives under a longer key and never counts here.
export type Slot = { key: string; chapterId: string; answered: number; total: number; title?: string; parked: boolean };
type Kept = { round?: Round; title?: string; parked?: boolean };

export function savedSlots(store: Store, userId: string): Slot[] {
  const prefix = activeKey(userId, '');
  const found: Slot[] = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      const chapterId = key?.startsWith(prefix) ? key.slice(prefix.length) : '';
      if (!key || !chapterId || chapterId.includes(':')) continue;
      const game = JSON.parse(store.getItem(key) ?? 'null') as Kept | null;
      const round = game?.round;
      if (!Array.isArray(round?.answers) || !Array.isArray(round.questionIds) || round.answers.length === 0 || outcome(round) !== 'playing') continue;
      found.push({ key, chapterId, answered: round.answers.length, total: round.questionIds.length, title: game?.title, parked: game?.parked === true });
    }
  } catch {} // blocked storage: no slot
  return found;
}

// What opening a stage meets. `resume`: she saved and exited this stage, so ask. `reload`: the same game
// was only interrupted (a reload), so it simply goes on. `overwrite`: another stage holds the slot.
export type Entry = { kind: 'fresh' } | { kind: 'reload' } | { kind: 'resume'; slot: Slot } | { kind: 'overwrite'; slots: Slot[] };

export function entry(slots: Slot[], chapterId: string): Entry {
  const own = slots.find(slot => slot.chapterId === chapterId);
  const others = slots.filter(slot => slot.chapterId !== chapterId);
  if (others.length) return { kind: 'overwrite', slots: others };
  if (!own) return { kind: 'fresh' };
  return own.parked ? { kind: 'resume', slot: own } : { kind: 'reload' };
}

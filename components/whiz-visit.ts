import type { PlantLook } from './plant-motion';
import { MASTER_CLEARS } from '../lib/progress.ts';

/** What the path looked like: where Whiz stood, and every stage's plant. */
export type PathSnapshot = { at: string; plants: PlantLook[] };
export type PlantStep = { from: PlantLook; to: PlantLook };

const RANK = { stone: 0, refresh: 1, learning: 1, 'getting-there': 2, mastered: 3 };
const better = (from: PlantLook, to: PlantLook) =>
  RANK[to.state] > RANK[from.state]
  || (to.state === from.state && to.state !== 'refresh' && ((to.clears ?? 0) > (from.clears ?? 0) || (to.state === 'mastered' && to.tier > from.tier)));

/** Where the quiz leaves a ClearNote for the path to play. */
export const clearNoteKey = (chapterId: string) => `whiz-cleared:${chapterId}`;

/** What a saved stage round reports (see saveQuiz): the status before it and the clears after it. */
export type ClearNote = { before: string; clears: number; at?: number };

/** Fired on window when the quiz writes a ClearNote after the path has already rendered (a slow or offline save). */
export const CLEAR_EVENT = 'whiz-cleared';
/** A note nobody showed within this long is dropped, so an old one cannot play a clear that is long past. */
export const NOTE_MS = 10 * 60_000;
export const noteExpired = (note: ClearNote, now: number) => note.at !== undefined && now - note.at > NOTE_MS;

/** How that stage's plant looked before the clear. */
export function lookBefore(id: string, note: ClearNote): PlantLook {
  const count = Math.max(0, note.clears - 1);
  const state = note.before === 'not-started' ? 'stone' : note.before as PlantLook['state'];
  return { id, state, tier: count - MASTER_CLEARS, clears: state === 'learning' || state === 'getting-there' ? Math.min(count, MASTER_CLEARS - 1) : undefined };
}

/**
 * What to play since the last visit: a thirsty plant to water, plants that grew, and the row Whiz starts from.
 * `cleared` holds the look before every clear not shown yet. It beats the last visit, which a new tab or a restarted app does not have.
 */
export function planVisit(last: PathSnapshot | null, now: PathSnapshot, cleared: PlantLook[] = []): { water?: PlantStep; grown: PlantStep[]; from?: string } {
  const steps = now.plants.flatMap(to => {
    const from = cleared.find(plant => plant.id === to.id) ?? last?.plants.find(plant => plant.id === to.id);
    return from && better(from, to) ? [{ from, to }] : [];
  });
  const water = steps.find(step => step.from.state === 'refresh');
  const from = (water ?? steps[0])?.to.id ?? last?.at;
  return { water, grown: steps.filter(step => step !== water), from: from === now.at ? undefined : from };
}

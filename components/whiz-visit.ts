import type { PlantLook } from './plant-motion';

/** What the path looked like: where Whiz stood, and every stage's plant. */
export type PathSnapshot = { at: string; plants: PlantLook[] };
export type PlantStep = { from: PlantLook; to: PlantLook };

const RANK = { stone: 0, refresh: 1, learning: 1, 'getting-there': 2, mastered: 3 };
const better = (from: PlantLook, to: PlantLook) =>
  RANK[to.state] > RANK[from.state]
  || (to.state === from.state && to.state !== 'refresh' && ((to.clears ?? 0) > (from.clears ?? 0) || (to.state === 'mastered' && to.tier > from.tier)));

/** What to play since the last visit: a thirsty plant to water, plants that grew, and the row Whiz starts from. */
export function planVisit(last: PathSnapshot | null, now: PathSnapshot): { water?: PlantStep; grown: PlantStep[]; from?: string } {
  const steps = now.plants.flatMap(to => {
    const from = last?.plants.find(plant => plant.id === to.id);
    return from && better(from, to) ? [{ from, to }] : [];
  });
  const water = steps.find(step => step.from.state === 'refresh');
  const from = (water ?? steps[0])?.to.id ?? last?.at;
  return { water, grown: steps.filter(step => step !== water), from: from === now.at ? undefined : from };
}

export type Difficulty = 1 | 2 | 3;
export type Pickable = { id: string; difficulty?: Difficulty; type?: string };

const difficulties: Difficulty[] = [1, 2, 3];
// Percent easy, medium, hard. Stage difficulty ramps across a chapter; milestone tests lean hard.
export type Mix = [number, number, number];
export const STAGE_MIX: Mix = [40, 45, 15];
export const STAGE_MIXES: readonly Mix[] = [
  [40, 45, 15], // Stage 1 (index 0): Foundation
  [20, 45, 35], // Stage 2 (index 1): Mechanisms
  [10, 30, 60], // Stage 3+ (index >= 2): Mastery & Synthesis
];
export const TEST_MIX: Mix = [20, 40, 40];
export const MILESTONE_MIX: Mix = [0, 30, 70];

export const STAGE_MASTERY_PRIORITY_TYPES = ['structured', 'scenario', 'multi'] as const;
export const MILESTONE_PRIORITY_TYPES = ['structured', 'scenario'] as const;

export type SelectOptions = {
  priorityTypes?: readonly string[];
  missedIds?: readonly string[];
};

/** Returns the difficulty mix for a 0-based stage index within a chapter group. */
export function stageMix(stageIndexInChapter: number): Mix {
  if (stageIndexInChapter <= 0) return STAGE_MIXES[0];
  if (stageIndexInChapter === 1) return STAGE_MIXES[1];
  return STAGE_MIXES[2];
}

/** Returns selection options for a 0-based stage index within a chapter group. */
export function stageSelectionOptions(stageIndexInChapter: number): SelectOptions {
  return stageIndexInChapter >= 2 ? { priorityTypes: STAGE_MASTERY_PRIORITY_TYPES } : {};
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

// The same seed always gives the same order (FNV-1a feeding mulberry32).
export function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = Math.imul(state + 0x6D2B79F5, 1);
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The seed is the round's session id, kept with the round, so a resumed round keeps its option order.
export function shuffleOptions<
  O,
  Q extends {
    id: string;
    type?: string;
    options: O[];
    rightItems?: { id: string; text: string }[];
    bank?: { id: string; text: string }[];
  },
>(questions: Q[], seed: string): Q[] {
  return questions.map(q => {
    const rng = seededRandom(`${seed}:${q.id}`);
    if (q.type === 'matching' && Array.isArray(q.rightItems)) {
      return { ...q, rightItems: shuffle(q.rightItems, rng) };
    }
    if (q.type === 'cloze' && Array.isArray(q.bank)) {
      return { ...q, bank: shuffle(q.bank, rng) };
    }
    if (q.type === 'structured') {
      return q;
    }
    return { ...q, options: shuffle(q.options, rng) };
  });
}

// Easy first, hard ones spread through the middle. Two hard ones do not touch while enough others remain,
// so a missed hard question is always followed by an easier one first.
export function arrange<T extends { difficulty?: Difficulty }>(items: T[], random: () => number = Math.random): T[] {
  const shuffled = shuffle(items, random);
  const hard = shuffled.filter(item => item.difficulty === 3);
  const rest = shuffled.filter(item => item.difficulty !== 3);
  const easy = rest.findIndex(item => item.difficulty === 1);
  if (easy > 0) rest.unshift(...rest.splice(easy, 1));
  // A gap is "after the n-th other question". The last gap is used only when there is no room elsewhere.
  const span = hard.length < rest.length ? rest.length - 1 : rest.length;
  const count = Math.min(hard.length, span);
  const gaps = new Set(Array.from({ length: count }, (_, i) => 1 + Math.floor((i + 0.5) * span / count)));
  const out = rest.flatMap((item, i) => (gaps.has(i + 1) ? [item, hard.pop()!] : [item]));
  return [...out, ...hard];
}

// Whole quotas by largest remainder; on a tie the harder tier gets the extra one.
function allocateQuotas(total: number, weights: readonly [number, number, number]): [number, number, number] {
  const sum = weights[0] + weights[1] + weights[2];
  if (total <= 0 || sum <= 0) return [0, 0, 0];
  const exact = weights.map(w => (total * w) / sum);
  const quotas = exact.map(Math.floor) as [number, number, number];
  [2, 1, 0]
    .sort((a, b) => (exact[b] % 1) - (exact[a] % 1))
    .slice(0, total - (quotas[0] + quotas[1] + quotas[2]))
    .forEach(i => quotas[i]++);
  return quotas;
}

function sortCandidates<T extends Pickable>(
  items: T[],
  recency: Map<string, number>,
  prioritySet: Set<string> | null,
  missedSet: Set<string> | null,
  random: () => number,
): T[] {
  const bucketOf = (q: T) => (missedSet?.has(q.id) ? 0 : !recency.has(q.id) ? 1 : 2);
  const priorityOf = (q: T) => (prioritySet ? (prioritySet.has(q.type ?? '') ? 0 : 1) : 0);
  return shuffle(items, random).sort((a, b) => {
    const ba = bucketOf(a);
    const bb = bucketOf(b);
    if (ba !== bb) return ba - bb;
    if (ba === 2) {
      const ra = recency.get(a.id) ?? -1;
      const rb = recency.get(b.id) ?? -1;
      if (ra !== rb) return ra - rb;
    }
    return priorityOf(a) - priorityOf(b);
  });
}

function pickFromOrdered<T extends Pickable>(
  ordered: T[],
  quotas: [number, number, number],
  mix: Mix,
  selected: Set<T>,
) {
  const take = (difficulty: Difficulty, n: number) => {
    const found = ordered.filter(q => (q.difficulty ?? 2) === difficulty && !selected.has(q)).slice(0, Math.max(0, n));
    found.forEach(q => selected.add(q));
    return found.length;
  };
  const short = difficulties.map((difficulty, i) => quotas[i] - take(difficulty, quotas[i]));
  difficulties.forEach((difficulty, i) => {
    const nearest = difficulties
      .filter(d => d !== difficulty)
      .sort((a, b) => Math.abs(a - difficulty) - Math.abs(b - difficulty) || mix[b - 1] - mix[a - 1]);
    for (const other of nearest) short[i] -= take(other, short[i]);
  });
}

export function selectQuestions<T extends Pickable>(
  pool: T[],
  size: number,
  seen: string[] = [],
  mix: Mix = STAGE_MIX,
  random: () => number = Math.random,
  options: SelectOptions = {},
): T[] {
  const count = Math.min(size, pool.length);
  if (count === 0) return [];

  // A repeated id keeps its last index, so the latest sighting counts.
  const recency = new Map(seen.map((id, index) => [id, index]));
  const prioritySet = options.priorityTypes?.length ? new Set(options.priorityTypes) : null;
  const missedSet = options.missedIds?.length ? new Set(options.missedIds) : null;
  const quotas = allocateQuotas(count, mix);

  const unseen = pool.filter(q => !recency.has(q.id));
  const seenPool = pool.filter(q => recency.has(q.id));
  const selected = new Set<T>();

  if (unseen.length >= count) {
    const orderedUnseen = sortCandidates(unseen, recency, prioritySet, missedSet, random);
    pickFromOrdered(orderedUnseen, quotas, mix, selected);
    return arrange([...selected], random);
  }

  // Always serve all unseen questions from the bank before repeating any previously seen question.
  unseen.forEach(q => selected.add(q));
  const remaining = count - selected.size;
  if (remaining > 0 && seenPool.length > 0) {
    const have = difficulties.map(d => unseen.filter(q => (q.difficulty ?? 2) === d).length);
    const deficits: [number, number, number] = [
      Math.max(0, quotas[0] - have[0]),
      Math.max(0, quotas[1] - have[1]),
      Math.max(0, quotas[2] - have[2]),
    ];
    const remQuotas = allocateQuotas(remaining, deficits[0] + deficits[1] + deficits[2] > 0 ? deficits : mix);
    const orderedSeen = sortCandidates(seenPool, recency, prioritySet, missedSet, random);
    pickFromOrdered(orderedSeen, remQuotas, mix, selected);
  }

  return arrange([...selected], random);
}

export function selectAcross<T extends Pickable>(
  pools: T[][],
  total: number,
  seen: string[] = [],
  random: () => number = Math.random,
  mix: Mix = TEST_MIX,
  options: SelectOptions = {},
): T[] {
  const shares = pools.map(() => 0);
  // Shuffled so the same topics do not always get the spare slots.
  const order = shuffle(pools.map((_, index) => index), random);
  let left = Math.min(total, pools.reduce((sum, pool) => sum + pool.length, 0));
  if (left === 0) return [];
  while (left > 0) {
    for (const index of order) {
      if (left > 0 && shares[index] < pools[index].length) {
        shares[index]++;
        left--;
      }
    }
  }

  const count = shares.reduce((sum, n) => sum + n, 0);
  const recency = new Map(seen.map((id, index) => [id, index]));
  const prioritySet = options.priorityTypes?.length ? new Set(options.priorityTypes) : null;
  const missedSet = options.missedIds?.length ? new Set(options.missedIds) : null;
  const bucketOf = (q: T) => (missedSet?.has(q.id) ? 0 : !recency.has(q.id) ? 1 : 2);
  const candidates = pools.map(pool => sortCandidates(pool, recency, prioritySet, missedSet, random));

  const quotas = allocateQuotas(count, mix);
  const poolLeft = [...shares];
  const picked = new Set<T>();

  const takeOne = (poolIdx: number, difficulty: Difficulty, maxBucket: number): boolean => {
    const found = candidates[poolIdx].find(
      q => !picked.has(q) && (q.difficulty ?? 2) === difficulty && bucketOf(q) <= maxBucket,
    );
    if (!found) return false;
    picked.add(found);
    poolLeft[poolIdx]--;
    return true;
  };

  // Fill global difficulty quotas across pools in descending mix order, preferring missed/unseen first.
  const diffOrder = [...difficulties].sort((a, b) => mix[b - 1] - mix[a - 1] || b - a);
  const maxBuckets = missedSet ? [0, 1, 2] : [1, 2];

  for (const d of diffOrder) {
    for (const maxBucket of maxBuckets) {
      let progress = true;
      while (quotas[d - 1] > 0 && progress) {
        progress = false;
        for (const idx of order) {
          if (quotas[d - 1] > 0 && poolLeft[idx] > 0 && takeOne(idx, d, maxBucket)) {
            quotas[d - 1]--;
            progress = true;
          }
        }
      }
    }
  }

  // Fallback: if any pool still owes slots for an unmet difficulty quota, draw from nearest difficulty.
  for (const d of diffOrder) {
    if (quotas[d - 1] <= 0) continue;
    const nearest = difficulties
      .filter(other => other !== d)
      .sort((a, b) => Math.abs(a - d) - Math.abs(b - d) || mix[b - 1] - mix[a - 1]);
    for (const other of nearest) {
      for (const maxBucket of maxBuckets) {
        let progress = true;
        while (quotas[d - 1] > 0 && progress) {
          progress = false;
          for (const idx of order) {
            if (quotas[d - 1] > 0 && poolLeft[idx] > 0 && takeOne(idx, other, maxBucket)) {
              quotas[d - 1]--;
              progress = true;
            }
          }
        }
      }
    }
  }

  return arrange([...picked], random);
}

export type Difficulty = 1 | 2 | 3;
export type Pickable = { id: string; difficulty?: Difficulty };

const difficulties: Difficulty[] = [1, 2, 3];
// Percent easy, medium, hard. A stage round of 10 is 4, 4, 2; tests and the final lean hard.
export type Mix = [number, number, number];
export const STAGE_MIX: Mix = [40, 40, 20];
export const TEST_MIX: Mix = [20, 40, 40];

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
    state = (state + 0x6D2B79F5) | 0;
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

export function selectQuestions<T extends Pickable>(
  pool: T[],
  size: number,
  seen: string[] = [],
  mix: Mix = STAGE_MIX,
  random: () => number = Math.random,
): T[] {
  const count = Math.min(size, pool.length);
  if (count === 0) return [];

  // A repeated id keeps its last index, so the latest sighting counts.
  const recency = new Map(seen.map((id, index) => [id, index]));
  const ordered = shuffle(pool, random).sort((a, b) =>
    (recency.get(a.id) ?? -1) - (recency.get(b.id) ?? -1));
  const selected = new Set<T>();
  const take = (difficulty: Difficulty, n: number) => {
    const found = ordered.filter(q => (q.difficulty ?? 2) === difficulty && !selected.has(q)).slice(0, Math.max(0, n));
    found.forEach(q => selected.add(q));
    return found.length;
  };
  // Whole quotas by largest remainder; on a tie the harder tier gets the extra one.
  const exact = mix.map(percent => count * percent / 100);
  const quotas = exact.map(Math.floor);
  [2, 1, 0].sort((a, b) => (exact[b] % 1) - (exact[a] % 1))
    .slice(0, count - quotas.reduce((sum, n) => sum + n, 0)).forEach(i => quotas[i]++);

  // Each difficulty draws unseen questions first. A short tier is made up from the nearest one.
  const short = difficulties.map((difficulty, i) => quotas[i] - take(difficulty, quotas[i]));
  difficulties.forEach((difficulty, i) => {
    const nearest = difficulties.filter(d => d !== difficulty)
      .sort((a, b) => Math.abs(a - difficulty) - Math.abs(b - difficulty) || mix[b - 1] - mix[a - 1]);
    for (const other of nearest) short[i] -= take(other, short[i]);
  });
  return arrange([...selected], random);
}

export function selectAcross<T extends Pickable>(
  pools: T[][],
  total: number,
  seen: string[] = [],
  random: () => number = Math.random,
): T[] {
  const shares = pools.map(() => 0);
  // Shuffled so the same topics do not always get the spare slots.
  const order = shuffle(pools.map((_, index) => index), random);
  let left = Math.min(total, pools.reduce((sum, pool) => sum + pool.length, 0));
  while (left > 0) {
    for (const index of order) {
      if (left > 0 && shares[index] < pools[index].length) {
        shares[index]++;
        left--;
      }
    }
  }
  return arrange(pools.flatMap((pool, index) => selectQuestions(pool, shares[index], seen, TEST_MIX, random)), random);
}

export type Difficulty = 1 | 2 | 3;
export type Pickable = { id: string; difficulty: Difficulty };

const difficulties: Difficulty[] = [1, 2, 3];

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

export function selectQuestions<T extends Pickable>(
  pool: T[],
  size: number,
  seen: string[] = [],
  attempt = 0,
  random: () => number = Math.random,
): T[] {
  const count = Math.min(size, pool.length);
  if (count === 0) return [];

  // A repeated id keeps its last index, so the latest sighting counts.
  const recency = new Map(seen.map((id, index) => [id, index]));
  const ordered = shuffle(pool, random).sort((a, b) =>
    (recency.get(a.id) ?? -1) - (recency.get(b.id) ?? -1));
  const selected = new Set<T>();
  const easyCount = (attempt % 2 ? Math.floor : Math.ceil)(count * 45 / 100);
  const mediumCount = Math.round(count * 40 / 100);
  const quotas = [easyCount, mediumCount, count - easyCount - mediumCount];

  // Each difficulty draws unseen questions first, preserving the mix where its pool allows.
  difficulties.forEach((difficulty, index) => {
    ordered.filter(question => question.difficulty === difficulty)
      .slice(0, quotas[index]).forEach(question => selected.add(question));
  });
  for (const question of ordered) {
    if (selected.size === count) break;
    selected.add(question);
  }
  return shuffle([...selected], random);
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
  // Random rounding side: always rounding up would never draw a hard question from a share of 5.
  return shuffle(pools.flatMap((pool, index) =>
    selectQuestions(pool, shares[index], seen, Number(random() < 0.5), random)), random);
}

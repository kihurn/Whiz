// Training card queue: "Got it" drops the front card, "Again" sends it to the end.
export function nextQueue<T>(queue: T[], gotIt: boolean): T[] {
  const [first, ...rest] = queue;
  return gotIt || queue.length === 0 ? rest : [...rest, first];
}

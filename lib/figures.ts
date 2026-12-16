// Pictures on a lecture page: where they sit (from pdf.js's operator list) and which are worth keeping. Pure: runs under node --test.

// A crop of one page, as fractions of the page: left, top, width, height.
export type Box = { x: number; y: number; w: number; h: number };
export type Found = Box & { key: string }; // key: same spot and same pixel size on another page means the same picture

type Matrix = number[];
export type Ops = { save: number; restore: number; transform: number; paintFormXObjectBegin: number; paintFormXObjectEnd: number; paintImageXObject: number; paintInlineImageXObject: number };

export const MIN_AREA = 0.02; // below this share of the page it is an icon or a bullet
export const MIN_SIDE = 0.08; // thinner than this it is a rule or a banner strip
export const MAX_PER_PAGE = 6;
const REPEATS = 3; // on this many pages it is a logo or a background

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// A box held inside the page, or null when it is not usable.
export function cleanBox(input: unknown): Box | null {
  if (!input || typeof input !== 'object') return null;
  const { x, y, w, h } = input as Record<string, unknown>;
  if (![x, y, w, h].every(Number.isFinite)) return null;
  const left = round(clamp(x as number));
  const top = round(clamp(y as number));
  const box = { x: left, y: top, w: round(clamp((x as number) + (w as number)) - left), h: round(clamp((y as number) + (h as number)) - top) };
  return box.w >= 0.02 && box.h >= 0.02 ? box : null;
}

// Every image a page paints, as a box on the page. `view` is the viewport transform at scale 1, `width` and `height` its size.
export function imageBoxes(fnArray: ArrayLike<number>, argsArray: unknown[], ops: Ops, view: Matrix, width: number, height: number): Found[] {
  const out: Found[] = [];
  const stack: Matrix[] = [];
  let ctm = view;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[];
    if (fn === ops.save) stack.push(ctm);
    else if (fn === ops.restore || fn === ops.paintFormXObjectEnd) ctm = stack.pop() ?? view;
    else if (fn === ops.transform) ctm = multiply(ctm, args as Matrix);
    else if (fn === ops.paintFormXObjectBegin) {
      stack.push(ctm);
      if (args[0]) ctm = multiply(ctm, Array.from(args[0] as ArrayLike<number>));
    } else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject) {
      // An image fills the unit square under the current matrix.
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => [ctm[0] * u + ctm[2] * v + ctm[4], ctm[1] * u + ctm[3] * v + ctm[5]]);
      const xs = corners.map(c => c[0] / width);
      const ys = corners.map(c => c[1] / height);
      const box = cleanBox({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
      if (!box) continue;
      const pixels = fn === ops.paintImageXObject ? `${args[1]}x${args[2]}` : `${(args[0] as { width: number }).width}x${(args[0] as { height: number }).height}`;
      out.push({ ...box, key: `${box.x.toFixed(2)},${box.y.toFixed(2)},${box.w.toFixed(2)},${box.h.toFixed(2)},${pixels}` });
    }
  }
  return out;
}

const inside = (a: Box, b: Box) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;

// The candidates of a whole lecture: tiny, thin, repeated and layered pictures dropped, the largest few of each page kept.
export function pickFigures(pages: { pageNo: number; boxes: Found[] }[]): (Box & { pageNo: number })[] {
  const seen = new Map<string, number>();
  for (const p of pages) for (const key of new Set(p.boxes.map(b => b.key))) seen.set(key, (seen.get(key) ?? 0) + 1);
  return pages.flatMap(({ pageNo, boxes }) => {
    const kept: Box[] = [];
    // Largest first, so a mask or a shadow drawn inside a picture is dropped.
    for (const { key, ...box } of [...boxes].sort((a, b) => b.w * b.h - a.w * a.h)) {
      if (box.w * box.h < MIN_AREA || box.w < MIN_SIDE || box.h < MIN_SIDE || seen.get(key)! >= REPEATS) continue;
      if (kept.length < MAX_PER_PAGE && !kept.some(k => inside(box, k))) kept.push(box);
    }
    return kept.map(b => ({ pageNo, ...b }));
  });
}

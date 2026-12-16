// The saved pictures of a lecture, shared across the library. Pure of Next.js: runs under node --test.
import { cleanBox, type Box } from './figures.ts';
import type { Exec } from './jobs.ts';

export const MAX_CAPTION = 200;
export const MAX_FOUND = 1000; // one save from the browser

export type Figure = Box & { id: string; pageNo: number; caption: string; source: 'auto' | 'drawn'; kept: boolean };

// Shortest form of a stored real, so a box reads back as it was written.
const num = (v: unknown) => Math.round(Number(v) * 1000) / 1000;

export async function listFigures(sql: Exec, documentId: string): Promise<Figure[]> {
  const rows = await sql(
    `select f.* from page_figures f where f.document_id = $1 order by f.page_no, f.y, f.x`,
    [documentId],
  );
  return rows.map(r => ({
    id: r.id as string, pageNo: r.page_no as number, x: num(r.x), y: num(r.y), w: num(r.w), h: num(r.h),
    caption: r.caption as string, source: r.source as Figure['source'], kept: r.kept as boolean,
  }));
}

// Boxes from the browser, held to the page. Ones that are not usable are left out.
export function cleanFound(input: unknown): (Box & { pageNo: number })[] | null {
  if (!Array.isArray(input) || input.length > MAX_FOUND) return null;
  return input.flatMap(f => {
    const box = cleanBox(f);
    const pageNo = (f as { pageNo?: unknown } | null)?.pageNo;
    return box && Number.isInteger(pageNo) && (pageNo as number) > 0 ? [{ pageNo: pageNo as number, ...box }] : [];
  });
}

// Found pictures are only candidates: the owner picks the ones that matter, so they start not shown. A drawn box is shown.
// Searching again adds what is new and leaves the owner's choices alone; drawing a box again shows it. Returns how many rows were added or brought back.
export async function addFigures(sql: Exec, documentId: string, source: Figure['source'], figures: (Box & { pageNo: number })[]): Promise<number> {
  const rows = await sql(
    `with d as (select id, pages from documents where id = $1)
     insert into page_figures (document_id, page_no, x, y, w, h, source, kept)
     select d.id, (f->>'pageNo')::int, (f->>'x')::real, (f->>'y')::real, (f->>'w')::real, (f->>'h')::real, $2, $2::text = 'drawn'
     from d, jsonb_array_elements($3::jsonb) f where (f->>'pageNo')::int <= d.pages
     on conflict (document_id, page_no, x, y, w, h) ${source === 'drawn' ? 'do update set kept = true' : 'do nothing'}
     returning 1`,
    [documentId, source, JSON.stringify(figures)],
  );
  return rows.length;
}

export async function updateFigure(sql: Exec, id: string, change: { caption?: string; kept?: boolean }): Promise<boolean> {
  const rows = await sql(
    `update page_figures f set caption = coalesce($2, f.caption), kept = coalesce($3, f.kept)
     where f.id = $1 returning 1`,
    [id, change.caption?.slice(0, MAX_CAPTION) ?? null, change.kept ?? null],
  );
  return rows.length > 0;
}

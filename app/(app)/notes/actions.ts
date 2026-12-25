'use server';

import { revalidatePath } from 'next/cache';
import { getAllowedUser, getOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { cleanBox } from '@/lib/figures';
import { addFigures, cleanFound, updateFigure } from '@/lib/figures-db';
import { sha256 } from '@/lib/hash';
import { exec, inTransaction } from '@/lib/jobs-server';
import { hideQuestion, saveQuestion } from '@/lib/question-edit';
import { parseImportedPack, saveImportedPack } from '@/lib/import-materials';
import { addDocument, createSubjectRow, documentPages, finishReading, loadDocument, savePages, saveEditedText, unreadDocuments, usedBytes } from '@/lib/notes-db';
import { cleanEdit, deleteSection, loadSection, removeLectureAndStage, removeSubjectRow, saveSection, subjectBlobPaths } from '@/lib/notes-sections';
import { MAX_TEXT, cleanPages } from '@/lib/notes-read';
import { MAX_FILE, NOT_PDF, STORAGE_FULL, TOO_BIG, CAP, cleanSubjectName, duplicateMessage, ownsPath, pathPrefix, stageTitle } from '@/lib/notes-rules';
import { storage } from '@/lib/storage';

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const SAFE = 'Something went wrong. Your files are safe, so try again.';
const NOT_OWNER = 'Only the owner can edit this content.';

export async function createSubject(name: unknown): Promise<Result<{ subjectId: string }>> {
  const user = await requireUser();
  const clean = cleanSubjectName(name);
  if (!clean) return { ok: false, message: 'Give the subject a name of up to 60 characters.' };
  const subjectId = await createSubjectRow(user.id, clean);
  if (!subjectId) return { ok: false, message: 'A subject with that name already exists.' };
  revalidatePath('/', 'layout');
  return { ok: true, subjectId };
}

export async function renameSubject(subjectId: unknown, name: unknown): Promise<Result<{ name: string }>> {
  const user = await getAllowedUser();
  if (!user) return { ok: false, message: 'Please sign in first.' };
  if (!isUuid(subjectId)) return { ok: false, message: SAFE };
  const clean = cleanSubjectName(name);
  if (!clean) return { ok: false, message: 'Give the subject a name of up to 60 characters.' };
  try {
    const clash = await exec(
      `select id from subjects where lower(trim(name)) = lower(trim($1)) and id <> $2 limit 1`,
      [clean, subjectId],
    );
    if (clash.length > 0) return { ok: false, message: 'A subject with that name already exists.' };

    const updated = await exec(
      `update subjects set name = $1 where id = $2 returning name`,
      [clean, subjectId],
    );
    if (updated.length === 0) return { ok: false, message: 'That subject is already gone.' };

    revalidatePath('/', 'layout');
    return { ok: true, name: clean };
  } catch (error) {
    console.error('renameSubject', error);
    return { ok: false, message: SAFE };
  }
}

// Called after the browser has uploaded the PDF straight to storage. Nothing the browser says
// about the file is trusted: size, type and hash are read from the stored copy.
export async function finalizeUpload(input: { subjectId: unknown; blobPath: unknown; fileName: unknown; pages: unknown }): Promise<Result<{ documentId: string; chapterId: string }>> {
  const user = await requireUser();
  const { subjectId, blobPath, fileName, pages } = input;
  if (!isUuid(subjectId) || !ownsPath(blobPath, user.id) || typeof fileName !== 'string' || !Number.isInteger(pages) || (pages as number) < 1 || (pages as number) > 2000) {
    return { ok: false, message: SAFE };
  }
  const store = storage();
  try {
    const head = await store.head(blobPath);
    if (!head) return { ok: false, message: 'The upload did not finish. Add the file again.' };
    // The stray file goes in every rejection below, so a refused upload never fills the quota.
    const reject = async (message: string) => { await store.delete(blobPath); return { ok: false as const, message }; };
    if (head.size > MAX_FILE) return reject(TOO_BIG);
    const stream = await store.stream(blobPath);
    if (!stream) return { ok: false, message: SAFE };
    const { hex, isPdf } = await sha256(stream);
    if (!isPdf) return reject(NOT_PDF);
    // This file is already counted in used if an earlier finalize of it succeeded; that case returns below.
    if ((await usedBytes()) + head.size > CAP) return reject(STORAGE_FULL);
    const result = await addDocument({ userId: user.id, subjectId, title: stageTitle(fileName), blobPath, hash: hex, pages: pages as number, bytes: head.size });
    if (result.status === 'no-subject') return reject(SAFE);
    if (result.status === 'duplicate') {
      // The same call twice (a double tap) names the same path: keep that file.
      if (result.blobPath === blobPath) return { ok: false, message: SAFE };
      return reject(duplicateMessage(result.title));
    }
    revalidatePath('/', 'layout');
    return { ok: true, documentId: result.documentId, chapterId: result.chapterId };
  } catch (error) {
    console.error('finalizeUpload', error);
    return { ok: false, message: SAFE };
  }
}

// Deletes the lecture PDF, its notes, its stage, and its questions, then re-indexes remaining stages on the study plan.
export async function deleteLecture(documentId: unknown): Promise<Result<{ chapterKept: boolean }>> {
  const user = await getAllowedUser();
  if (!user) return { ok: false, message: 'Please sign in first.' };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const doc = await loadDocument(documentId);
    if (!doc) return { ok: false, message: 'That lecture is already gone.' };
    if (doc.hasPdf) await storage().delete(doc.blobPath); // file first: a retry after a failure still finds the row
    await inTransaction(sql => removeLectureAndStage(sql, documentId));
    revalidatePath('/', 'layout');
    return { ok: true, chapterKept: false };
  } catch (error) {
    console.error('deleteLecture', error);
    return { ok: false, message: SAFE };
  }
}

// Deletes an entire shared subject and all of its lectures, stages, notes, questions, and study plan data.
export async function deleteSubject(subjectId: unknown): Promise<Result> {
  const user = await getAllowedUser();
  if (!user) return { ok: false, message: 'Please sign in first.' };
  if (!isUuid(subjectId)) return { ok: false, message: SAFE };
  try {
    const { exists, blobPaths } = await subjectBlobPaths(exec, subjectId);
    if (!exists) return { ok: false, message: 'That subject is already gone.' };
    const realBlobs = blobPaths.filter(p => !p.startsWith('imported:'));
    await Promise.all(realBlobs.map(p => storage().delete(p)));
    await removeSubjectRow(exec, subjectId);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('deleteSubject', error);
    return { ok: false, message: SAFE };
  }
}

// What the + sheet needs when it opens the Add lecture step.
export async function uploadInfo() {
  const user = await requireUser();
  try {
    return {
      ok: true as const,
      used: await usedBytes(),
      prefix: pathPrefix(user.id),
      viaBlob: Boolean(process.env.BLOB_READ_WRITE_TOKEN), // no token: development uses the local upload route
      unread: await unreadDocuments(),
    };
  } catch (error) {
    console.error('uploadInfo', error);
    return { ok: false as const, message: SAFE };
  }
}

// Text the browser read from a lecture, a few pages at a time.
export async function saveNotePages(documentId: unknown, pages: unknown): Promise<Result<{ saved: number }>> {
  await requireUser();
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const count = await documentPages(documentId);
    const clean = count === null ? null : cleanPages(pages, count);
    if (!clean) return { ok: false, message: SAFE };
    return { ok: true, saved: await savePages(documentId, clean) };
  } catch (error) {
    console.error('saveNotePages', error);
    return { ok: false, message: SAFE };
  }
}

// The owner fixes the text of one page. It is saved as edited and never overwritten by reading again.
export async function saveEditedPage(documentId: unknown, pageNo: unknown, text: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId) || !Number.isInteger(pageNo) || (pageNo as number) < 1 || typeof text !== 'string' || text.length > MAX_TEXT) return { ok: false, message: SAFE };
  try {
    const saved = await saveEditedText(documentId, pageNo as number, text.replaceAll('\u0000', ''));
    return saved ? { ok: true } : { ok: false, message: SAFE };
  } catch (error) {
    console.error('saveEditedPage', error);
    return { ok: false, message: 'Your text is unchanged. Try again.' };
  }
}

// The browser read the last page. The notes job is created by the next look at /api/jobs.
export async function finishedReading(documentId: unknown): Promise<Result> {
  await requireUser();
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    if (!(await finishReading(documentId))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('finishedReading', error);
    return { ok: false, message: SAFE };
  }
}

// The owner edits or removes one live generated question.
export async function changeQuestion(id: unknown, action: unknown, edit?: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(id) || (action !== 'save' && action !== 'delete')) return { ok: false, message: SAFE };
  try {
    const ok = action === 'delete' ? await hideQuestion(exec, id) : await saveQuestion(exec, id, edit);
    if (!ok) return { ok: false, message: action === 'save' ? 'Every field needs text and a correct answer.' : SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('changeQuestion', error);
    return { ok: false, message: 'Nothing was changed. Try again.' };
  }
}

// Pictures the owner's browser found in the PDF. New ones are added; removed ones stay removed.
export async function saveFoundFigures(documentId: unknown, figures: unknown): Promise<Result<{ added: number }>> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  const clean = cleanFound(figures);
  if (!isUuid(documentId) || !clean) return { ok: false, message: SAFE };
  try {
    const added = await addFigures(exec, documentId, 'auto', clean);
    revalidatePath('/notes', 'layout');
    return { ok: true, added };
  } catch (error) {
    console.error('saveFoundFigures', error);
    return { ok: false, message: SAFE };
  }
}

// A box the owner drew on one page.
export async function addDrawnFigure(documentId: unknown, pageNo: unknown, box: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  const clean = cleanBox(box);
  if (!isUuid(documentId) || !Number.isInteger(pageNo) || (pageNo as number) < 1 || !clean) return { ok: false, message: 'Draw a bigger box around the picture.' };
  try {
    if (!(await addFigures(exec, documentId, 'drawn', [{ pageNo: pageNo as number, ...clean }]))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('addDrawnFigure', error);
    return { ok: false, message: SAFE };
  }
}

// The owner's caption, or removing and keeping a picture.
export async function changeFigure(id: unknown, change: { caption?: unknown; kept?: unknown }): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  const { caption, kept } = change ?? {};
  if (!isUuid(id) || (caption !== undefined && typeof caption !== 'string') || (kept !== undefined && typeof kept !== 'boolean')) return { ok: false, message: SAFE };
  try {
    if (!(await updateFigure(exec, id, { caption: caption?.replaceAll('\u0000', '').trim(), kept }))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('changeFigure', error);
    return { ok: false, message: SAFE };
  }
}

// The owner's change to one section of the notes.
export async function saveNoteSection(documentId: unknown, sectionId: unknown, edit: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  const clean = cleanEdit(edit);
  if (!isUuid(documentId) || !isUuid(sectionId) || !clean) return { ok: false, message: 'A section needs a heading. Keep the text a reasonable length.' };
  try {
    if (!(await saveSection(exec, documentId, sectionId, clean))) return { ok: false, message: 'That section is gone. Reload the page.' };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('saveNoteSection', error);
    return { ok: false, message: 'Your text is unchanged. Try again.' };
  }
}

export async function deleteNoteSection(documentId: unknown, sectionId: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId) || !isUuid(sectionId)) return { ok: false, message: SAFE };
  try {
    if (!(await deleteSection(exec, documentId, sectionId))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('deleteNoteSection', error);
    return { ok: false, message: SAFE };
  }
}

// The quiz source sheet: the section a question points at, and its slide. Null when there is none.
export async function sourcePage(sectionId: unknown, pageNumber: unknown) {
  await requireUser();
  if (!isUuid(sectionId) || !Number.isInteger(pageNumber) || (pageNumber as number) < 1) return null;
  try {
    return await loadSection(exec, sectionId, pageNumber as number);
  } catch (error) {
    console.error('sourcePage', error);
    return null;
  }
}

// Plugs LLM-generated notes, quiz questions, and flashcards straight into one or more stages.
export async function importStudyMaterials(input: {
  subjectId: unknown;
  targetDocumentId: unknown;
  mode: unknown;
  rawJson: unknown;
  fileName?: unknown;
}): Promise<Result<{ documentId: string; stageCount: number; stats: { stages: number; chapters: number; sections: number; questions: number; flashcards: number } }>> {
  const user = await getAllowedUser();
  if (!user) return { ok: false, message: 'Please sign in first.' };
  const { subjectId, targetDocumentId, mode, rawJson, fileName } = input;
  if (!isUuid(subjectId)) return { ok: false, message: SAFE };
  const docId = targetDocumentId === '' || targetDocumentId === null || targetDocumentId === undefined ? null : targetDocumentId;
  if (docId !== null && !isUuid(docId)) return { ok: false, message: SAFE };
  const cleanMode = mode === 'append' ? 'append' : 'replace';
  const cleanFileName = typeof fileName === 'string' && fileName.trim() ? fileName.trim().slice(0, 120) : null;
  const parsed = parseImportedPack(typeof rawJson === 'string' ? rawJson : '');
  if (!parsed.ok) return { ok: false, message: parsed.message };
  try {
    const saved = await inTransaction(sql => saveImportedPack(sql, {
      userId: user.id,
      subjectId,
      targetDocumentId: docId,
      fileName: cleanFileName,
      mode: cleanMode,
      pack: parsed.pack,
    }));
    if (!saved.ok) return { ok: false, message: saved.message };
    revalidatePath('/', 'layout');
    return { ok: true, documentId: saved.documentId, stageCount: saved.stageCount, stats: parsed.stats };
  } catch (error) {
    console.error('importStudyMaterials', error);
    return { ok: false, message: SAFE };
  }
}

'use server';

import { revalidatePath } from 'next/cache';
import { getOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { cleanBox } from '@/lib/figures';
import { addFigures, cleanFound, updateFigure } from '@/lib/figures-db';
import { sha256 } from '@/lib/hash';
import { mayGenerate } from '@/lib/core-client';
import { exec, startJob } from '@/lib/jobs-server';
import { latestJobs, planNotes } from '@/lib/notes-gen';
import { rejectDraft, saveQuestion, setQuestionStatus } from '@/lib/question-review';
import { planQuestions } from '@/lib/questions-gen';
import { addDocument, createSubjectRow, documentPages, loadDocument, removeDocument, savePages, saveScan, readText, saveEditedText, setReviewed, unreadDocuments, usedBytes } from '@/lib/notes-db';
import { approveNotes, approvedSection, cleanEdit, saveSection } from '@/lib/notes-draft';
import { MAX_TEXT, cleanPages, cleanScan } from '@/lib/notes-read';
import { MAX_FILE, NOT_PDF, STORAGE_FULL, TOO_BIG, CAP, cleanSubjectName, duplicateMessage, ownsPath, pathPrefix, stageTitle } from '@/lib/notes-rules';
import { storage } from '@/lib/storage';

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const SAFE = 'Something went wrong. Your files are safe, so try again.';
const NOT_OWNER = 'Only the owner can change lectures.';

export async function createSubject(name: unknown): Promise<Result<{ subjectId: string }>> {
  const user = await requireUser();
  const clean = cleanSubjectName(name);
  if (!clean) return { ok: false, message: 'Give the subject a name of up to 60 characters.' };
  const subjectId = await createSubjectRow(user.id, clean);
  if (!subjectId) return { ok: false, message: 'You already have a subject with that name.' };
  revalidatePath('/');
  return { ok: true, subjectId };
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
    if ((await usedBytes(user.id)) + head.size > CAP) return reject(STORAGE_FULL);
    const result = await addDocument({ userId: user.id, subjectId, title: stageTitle(fileName), blobPath, hash: hex, pages: pages as number, bytes: head.size });
    if (result.status === 'no-subject') return reject(SAFE);
    if (result.status === 'duplicate') {
      // The same call twice (a double tap) names the same path: keep that file.
      if (result.blobPath === blobPath) return { ok: false, message: SAFE };
      return reject(duplicateMessage(result.title));
    }
    revalidatePath('/');
    return { ok: true, documentId: result.documentId, chapterId: result.chapterId };
  } catch (error) {
    console.error('finalizeUpload', error);
    return { ok: false, message: SAFE };
  }
}

// Deletes the PDF, the page text and the stage, unless the stage already has questions: then it stays.
export async function deleteLecture(documentId: unknown): Promise<Result<{ chapterKept: boolean }>> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const doc = await loadDocument(user.id, documentId);
    if (!doc) return { ok: false, message: 'That lecture is already gone.' };
    await storage().delete(doc.blobPath); // file first: a retry after a failure still finds the row
    const { chapterKept } = await removeDocument(user.id, documentId);
    revalidatePath('/');
    return { ok: true, chapterKept };
  } catch (error) {
    console.error('deleteLecture', error);
    return { ok: false, message: SAFE };
  }
}

// What the + sheet needs when it opens the Add lecture step.
export async function uploadInfo() {
  const user = await requireUser();
  try {
    return {
      ok: true as const,
      used: await usedBytes(user.id),
      prefix: pathPrefix(user.id),
      viaBlob: Boolean(process.env.BLOB_READ_WRITE_TOKEN), // no token: development uses the local upload route
      unread: await unreadDocuments(user.id),
    };
  } catch (error) {
    console.error('uploadInfo', error);
    return { ok: false as const, message: SAFE };
  }
}

// Text the browser read from a lecture, a few pages at a time. Scoped to the signed-in user.
export async function saveNotePages(documentId: unknown, pages: unknown): Promise<Result<{ saved: number }>> {
  const user = await requireUser();
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const count = await documentPages(user.id, documentId);
    const clean = count === null ? null : cleanPages(pages, count);
    if (!clean) return { ok: false, message: SAFE };
    return { ok: true, saved: await savePages(user.id, documentId, clean) };
  } catch (error) {
    console.error('saveNotePages', error);
    return { ok: false, message: SAFE };
  }
}

// The owner's re-scan of an already read lecture: kind and links only, text and edits are never touched.
export async function saveScanPages(documentId: unknown, pages: unknown): Promise<Result<{ saved: number }>> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const count = await documentPages(user.id, documentId);
    const clean = count === null ? null : cleanScan(pages, count, await readText(user.id, documentId));
    if (!clean) return { ok: false, message: SAFE };
    const saved = await saveScan(user.id, documentId, clean);
    revalidatePath('/notes', 'layout');
    return { ok: true, saved };
  } catch (error) {
    console.error('saveScanPages', error);
    return { ok: false, message: SAFE };
  }
}

// The owner fixes the text of one page. It is saved as edited and never overwritten by reading again.
export async function saveEditedPage(documentId: unknown, pageNo: unknown, text: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId) || !Number.isInteger(pageNo) || (pageNo as number) < 1 || typeof text !== 'string' || text.length > MAX_TEXT) return { ok: false, message: SAFE };
  try {
    const saved = await saveEditedText(user.id, documentId, pageNo as number, text.replaceAll('\u0000', ''));
    return saved ? { ok: true } : { ok: false, message: SAFE };
  } catch (error) {
    console.error('saveEditedPage', error);
    return { ok: false, message: 'Your text is unchanged. Try again.' };
  }
}

export async function markReviewed(documentId: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    if (!(await setReviewed(user.id, documentId, true))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('markReviewed', error);
    return { ok: false, message: SAFE };
  }
}

// Starts the draft notes of a reviewed lecture, or hands back the job already under way.
export async function startNotes(documentId: unknown): Promise<Result<{ jobId: string; total: number }>> {
  const user = await getOwner();
  if (!user || !mayGenerate(user.email)) return { ok: false, message: 'The notes writer is turned off.' };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const open = (await latestJobs(exec, user.id, 'notes')).find(j => j.documentId === documentId && ['queued', 'running', 'paused'].includes(j.status));
    if (open) return { ok: true, jobId: open.id, total: open.total };
    const [doc] = await exec('select reviewed from documents where id = $1 and user_id = $2', [documentId, user.id]);
    if (!doc?.reviewed) return { ok: false, message: 'Mark the lecture reviewed first.' };
    const groups = await planNotes(exec, user.id, documentId);
    if (groups.length === 0) return { ok: false, message: 'There is no page text to write notes from.' };
    const jobId = await startJob(user.email, { userId: user.id, documentId, kind: 'notes', total: groups.length, params: { groups } });
    return jobId ? { ok: true, jobId, total: groups.length } : { ok: false, message: SAFE };
  } catch (error) {
    console.error('startNotes', error);
    return { ok: false, message: SAFE };
  }
}

// Starts draft questions and flashcards from the approved notes, or hands back the job already under way.
export async function startQuestions(documentId: unknown): Promise<Result<{ jobId: string; total: number }>> {
  const user = await getOwner();
  if (!user || !mayGenerate(user.email)) return { ok: false, message: 'The question writer is turned off.' };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    const open = (await latestJobs(exec, user.id, 'questions')).find(j => j.documentId === documentId && ['queued', 'running', 'paused'].includes(j.status));
    if (open) return { ok: true, jobId: open.id, total: open.total };
    const sections = await planQuestions(exec, user.id, documentId); // only the user's own approved sections
    if (sections.length === 0) return { ok: false, message: 'Approve the notes first.' };
    const jobId = await startJob(user.email, { userId: user.id, documentId, kind: 'questions', total: sections.length, params: { sections } });
    return jobId ? { ok: true, jobId, total: sections.length } : { ok: false, message: SAFE };
  } catch (error) {
    console.error('startQuestions', error);
    return { ok: false, message: SAFE };
  }
}

// The owner's verdict on, or edit of, one generated question of their own lecture.
export async function changeQuestion(id: unknown, action: unknown, edit?: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(id)) return { ok: false, message: SAFE };
  try {
    const ok = action === 'approve' ? await setQuestionStatus(exec, user.id, id, 'approved')
      : action === 'draft' ? await setQuestionStatus(exec, user.id, id, 'draft')
      : action === 'reject' ? await rejectDraft(exec, user.id, id)
      : action === 'save' && await saveQuestion(exec, user.id, id, edit);
    if (!ok) {
      if (action === 'save') return { ok: false, message: 'Every field needs text and a correct answer.' };
      return { ok: false, message: action === 'reject' ? 'This one has been answered before, so it stays as a draft.' : SAFE };
    }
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
    const added = await addFigures(exec, user.id, documentId, 'auto', clean);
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
    if (!(await addFigures(exec, user.id, documentId, 'drawn', [{ pageNo: pageNo as number, ...clean }]))) return { ok: false, message: SAFE };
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
    if (!(await updateFigure(exec, user.id, id, { caption: caption?.replaceAll('\u0000', '').trim(), kept }))) return { ok: false, message: SAFE };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('changeFigure', error);
    return { ok: false, message: SAFE };
  }
}

// The owner's change to one section of the newest draft.
export async function saveNoteSection(documentId: unknown, sectionId: unknown, edit: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  const clean = cleanEdit(edit);
  if (!isUuid(documentId) || !isUuid(sectionId) || !clean) return { ok: false, message: 'A section needs a heading. Keep the text a reasonable length.' };
  try {
    if (!(await saveSection(exec, user.id, documentId, sectionId, clean))) return { ok: false, message: 'These notes were written again. Reload the page.' };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('saveNoteSection', error);
    return { ok: false, message: 'Your text is unchanged. Try again.' };
  }
}

export async function approveDraft(documentId: unknown): Promise<Result> {
  const user = await getOwner();
  if (!user) return { ok: false, message: NOT_OWNER };
  if (!isUuid(documentId)) return { ok: false, message: SAFE };
  try {
    if (!(await approveNotes(exec, user.id, documentId))) return { ok: false, message: 'Finish writing the notes first.' };
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('approveDraft', error);
    return { ok: false, message: SAFE };
  }
}

// The quiz source sheet: the approved section a question points at, and its slide. Null when there is none.
export async function sourcePage(sectionId: unknown, pageNumber: unknown) {
  const user = await requireUser();
  if (!isUuid(sectionId) || !Number.isInteger(pageNumber) || (pageNumber as number) < 1) return null;
  try {
    return await approvedSection(exec, user.id, sectionId, pageNumber as number);
  } catch (error) {
    console.error('sourcePage', error);
    return null;
  }
}

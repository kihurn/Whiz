'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { sha256 } from '@/lib/hash';
import { addDocument, createSubjectRow, loadDocument, removeDocument, usedBytes } from '@/lib/notes-db';
import { MAX_FILE, NOT_PDF, STORAGE_FULL, TOO_BIG, CAP, cleanSubjectName, duplicateMessage, ownsPath, stageTitle } from '@/lib/notes-rules';
import { storage } from '@/lib/storage';

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const SAFE = 'Something went wrong. Your files are safe, so try again.';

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
  const user = await requireUser();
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

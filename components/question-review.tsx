'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { changeQuestion } from '@/app/(app)/notes/actions';
import type { ReviewQuestion, ReviewSection } from '@/lib/question-review';
import { BackLink } from './back-link';
import { PageZoom } from './page-zoom';
import { SectionBody } from './section-body';

type Item = { question: ReviewQuestion; section: ReviewSection | null };
const LEVEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' } as const;
const KIND: Record<string, string> = { mcq: 'Multiple choice', multi: 'Select all', scenario: 'Scenario', flashcard: 'Flashcard' };

function Card({ documentId, question: q, section }: Item & { documentId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<ReviewQuestion | null>(null); // set while editing
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const correct = q.answer.split(',');

  const act = async (action: 'approve' | 'draft' | 'reject' | 'save') => {
    setBusy(true);
    setProblem('');
    const r = await changeQuestion(q.id, action, action === 'save' ? form : undefined).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem(r?.message ?? 'We could not save that. Nothing was lost, so try again.');
    setForm(null);
    router.refresh();
  };
  const set = (change: Partial<ReviewQuestion>) => setForm(f => f && { ...f, ...change });
  const toggle = (id: string) => {
    if (!form) return;
    const now = form.answer.split(',').filter(Boolean);
    if (form.type !== 'multi') return set({ answer: id });
    set({ answer: (now.includes(id) ? now.filter(x => x !== id) : [...now, id]).sort().join(',') });
  };

  return (
    <li className="pair">
      <div className="card flex min-w-0 flex-col gap-2.5 px-4 py-3">
        <p className="flex flex-wrap items-center gap-2">
          <span className={`chip ${q.status === 'approved' ? 'ok' : 'check'}`}>{q.status === 'approved' ? 'Approved' : 'Draft'}</span>
          <span className="chip">{KIND[q.type] ?? q.type}</span>
          {q.type !== 'flashcard' && <span className="chip">{LEVEL[q.difficulty]}</span>}
        </p>
        {form ? (
          <>
            <label className="flex flex-col gap-1"><span className="text-sm font-bold">Question</span>
              <textarea className="ta !min-h-0" rows={3} value={form.prompt} onChange={e => set({ prompt: e.target.value })} />
            </label>
            {form.options ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-bold">Options (mark the correct {form.type === 'multi' ? 'ones' : 'one'})</legend>
                {form.options.map((o, i) => (
                  <span key={o.id} className="flex items-center gap-2">
                    <label className="grid size-11 flex-none place-items-center">
                      <span className="sr-only">Option {i + 1} is correct</span>
                      <input type={form.type === 'multi' ? 'checkbox' : 'radio'} name={`answer-${q.id}`} className="size-5"
                        checked={form.answer.split(',').includes(o.id)} onChange={() => toggle(o.id)} />
                    </label>
                    <input className="ta !min-h-0" aria-label={`Option ${i + 1}`} value={o.text}
                      onChange={e => set({ options: form.options!.map(x => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
                  </span>
                ))}
              </fieldset>
            ) : (
              <label className="flex flex-col gap-1"><span className="text-sm font-bold">Answer</span>
                <textarea className="ta !min-h-0" rows={2} value={form.answer} onChange={e => set({ answer: e.target.value })} />
              </label>
            )}
            {form.type !== 'flashcard' && (
              <>
                <label className="flex flex-col gap-1"><span className="text-sm font-bold">Explanation</span>
                  <textarea className="ta !min-h-0" rows={3} value={form.explanation} onChange={e => set({ explanation: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1"><span className="text-sm font-bold">Difficulty</span>
                  <select className="ta !min-h-11" value={form.difficulty} onChange={e => set({ difficulty: Number(e.target.value) as 1 | 2 | 3 })}>
                    {([1, 2, 3] as const).map(n => <option key={n} value={n}>{LEVEL[n]}</option>)}
                  </select>
                </label>
              </>
            )}
          </>
        ) : (
          <>
            <p className="font-bold whitespace-pre-line wrap-anywhere">{q.prompt}</p>
            {q.options ? (
              <ul className="flex flex-col gap-1.5">
                {q.options.map(o => (
                  <li key={o.id} className="wrap-anywhere">{correct.includes(o.id) ? <b>{o.text} (correct)</b> : o.text}</li>
                ))}
              </ul>
            ) : <p className="wrap-anywhere">{q.answer}</p>}
            {q.explanation && <p className="sub text-sm wrap-anywhere">{q.explanation}</p>}
          </>
        )}
        {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
        <div className="flex flex-wrap gap-2.5">
          {form ? (
            <>
              <button type="button" className="btn small primary" disabled={busy} onClick={() => void act('save')}>Save</button>
              <button type="button" className="btn small" disabled={busy} onClick={() => { setForm(null); setProblem(''); }}>Cancel</button>
            </>
          ) : (
            <>
              {q.status === 'draft'
                ? <button type="button" className="btn small primary" disabled={busy} onClick={() => void act('approve')}>Approve</button>
                : <button type="button" className="btn small" disabled={busy} onClick={() => void act('draft')}>Back to draft</button>}
              <button type="button" className="btn small" disabled={busy} onClick={() => setForm(q)}>Edit</button>
              {q.status === 'draft' && <button type="button" className="btn small" disabled={busy} onClick={() => void act('reject')}>Reject</button>}
            </>
          )}
        </div>
      </div>
      {section ? (
        <div className="min-w-0">
          <div className="ghead">
            <span className="flex flex-wrap">{section.sourcePages.map(n => <PageZoom key={n} documentId={documentId} pageNo={n} tag />)}</span>
            <h2>{section.heading}</h2>
          </div>
          <SectionBody section={section} />
        </div>
      ) : <p className="card sub p-4 text-sm">The section this came from is no longer in the notes.</p>}
    </li>
  );
}

export function QuestionReview({ doc, items }: { doc: { id: string; title: string; subjectId: string }; items: Item[] }) {
  const drafts = items.filter(i => i.question.status === 'draft').length;
  return (
    <main className="wide flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${doc.subjectId}/sources`} label="Back to Manage sources" />
        <p className="sub min-w-0 flex-1 truncate text-sm">{doc.title}</p>
      </div>
      <div>
        <h1>Check the questions</h1>
        <p className="sub text-sm" role="status">{drafts} to check, {items.length - drafts} approved. Only approved ones are asked.</p>
      </div>
      {items.length === 0
        ? <p className="card sub p-6 text-center">No questions written yet</p>
        : <ul className="flex flex-col gap-8">{items.map(i => <Card key={i.question.id} documentId={doc.id} {...i} />)}</ul>}
    </main>
  );
}

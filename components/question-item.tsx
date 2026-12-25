'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { changeQuestion } from '@/app/(app)/notes/actions';
import type { OwnerQuestion } from '@/lib/question-edit';
import { ICONS } from './notes-icons';

const LEVEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' } as const;

// Owner only (the server checks too): one live question, edited or deleted.
export function QuestionItem({ question: q }: { question: OwnerQuestion }) {
  const router = useRouter();
  const [form, setForm] = useState<OwnerQuestion | null>(null); // set while editing
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const correct = q.answer.split(',');

  const act = async (action: 'save' | 'delete') => {
    if (action === 'delete' && !confirm('Delete this question? It will not be asked again.')) return;
    setBusy(true);
    setProblem('');
    const r = await changeQuestion(q.id, action, action === 'save' ? form : undefined).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem(r?.message ?? 'We could not save that. Nothing was lost, so try again.');
    setForm(null);
    router.refresh();
  };
  const set = (change: Partial<OwnerQuestion>) => setForm(f => f && { ...f, ...change });
  const toggle = (id: string) => {
    if (!form) return;
    const now = form.answer.split(',').filter(Boolean);
    if (form.type !== 'multi') return set({ answer: id });
    set({ answer: (now.includes(id) ? now.filter(x => x !== id) : [...now, id]).sort().join(',') });
  };

  return (
    <li className="card flex min-w-0 flex-col gap-2.5 px-4 py-3">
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
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className="btn small primary" disabled={busy} onClick={() => void act('save')}>Save</button>
            <button type="button" className="btn small" disabled={busy} onClick={() => { setForm(null); setProblem(''); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p className="font-bold whitespace-pre-line wrap-anywhere">{q.prompt}</p>
          {q.options ? (
            <ul className="flex flex-col gap-1.5">
              {q.options.map(o => <li key={o.id} className="wrap-anywhere">{correct.includes(o.id) ? <b>{o.text} (correct)</b> : o.text}</li>)}
            </ul>
          ) : <p className="wrap-anywhere">{q.answer}</p>}
          {q.explanation && <p className="sub text-sm wrap-anywhere">{q.explanation}</p>}
          <div className="flex justify-end">
            {q.editable && <button type="button" className="iconbtn" aria-label={`Edit question: ${q.prompt}`} onClick={() => setForm(q)}>{ICONS.edit}</button>}
            <button type="button" className="iconbtn" aria-label={`Delete question: ${q.prompt}`} disabled={busy} onClick={() => void act('delete')}>{ICONS.trash}</button>
          </div>
        </>
      )}
      {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
    </li>
  );
}

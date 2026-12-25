'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteNoteSection, saveNoteSection } from '@/app/(app)/notes/actions';
import type { Figure } from '@/lib/figures-db';
import type { NoteSection } from '@/lib/notes-sections';
import type { OwnerQuestion } from '@/lib/question-edit';
import { BackLink } from './back-link';
import { FigureItem, FindFigures } from './figures';
import { ICONS } from './notes-icons';
import { PageZoom } from './page-zoom';
import { QuestionItem } from './question-item';
import { SectionBody } from './section-body';

type Section = NoteSection & { figures: Figure[]; questions: OwnerQuestion[] };
type Doc = { id: string; title: string; subjectId: string; hasPdf: boolean };

const toTerms = (text: string) => text.split('\n').map(line => {
  const at = line.indexOf(':');
  return at < 0 ? { term: line, definition: '' } : { term: line.slice(0, at), definition: line.slice(at + 1) };
});

function Field({ label, value, onChange, onBlur, rows }: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; rows: number }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-bold">{label}</span>
      <textarea className="ta !min-h-0" rows={rows} value={value} onChange={e => onChange(e.target.value)} onBlur={onBlur} />
    </label>
  );
}

function Questions({ label, questions }: { label: string; questions: OwnerQuestion[] }) {
  if (questions.length === 0) return null;
  return (
    <details>
      <summary className="link">{label} ({questions.length})</summary>
      <ul className="mt-2 flex flex-col gap-3">{questions.map(q => <QuestionItem key={q.id} question={q} />)}</ul>
    </details>
  );
}

// One section, saved when a field loses focus.
function SectionEditor({ doc, section: s }: { doc: Doc; section: Section }) {
  const router = useRouter();
  const [form, setForm] = useState({
    heading: s.heading, paragraphs: s.paragraphs.join('\n\n'), bullets: s.bullets.join('\n'),
    terms: s.keyTerms.map(k => `${k.term}: ${k.definition}`).join('\n'),
  });
  const [saved, setSaved] = useState(form);
  const [state, setState] = useState('');
  const set = (key: keyof typeof form) => (value: string) => setForm(f => ({ ...f, [key]: value }));
  const save = async () => {
    if (JSON.stringify(form) === JSON.stringify(saved)) return;
    setState('Saving…');
    const r = await saveNoteSection(doc.id, s.id, {
      heading: form.heading, paragraphs: form.paragraphs.split(/\n\s*\n/), bullets: form.bullets.split('\n'), keyTerms: toTerms(form.terms),
    }).catch(() => null);
    if (!r?.ok) return setState(r?.message ?? 'Not saved yet. Your text is still here.');
    setSaved(form);
    setState('Saved');
  };
  const remove = async () => {
    if (!confirm(`Delete the section "${s.heading}"? This cannot be undone.`)) return;
    const r = await deleteNoteSection(doc.id, s.id).catch(() => null);
    if (!r?.ok) return setState(r?.message ?? 'Nothing was deleted. Try again.');
    router.refresh();
  };
  return (
    <section className="nsec flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center">
        {doc.hasPdf && s.sourcePages.map(n => <PageZoom key={n} documentId={doc.id} pageNo={n} tag />)}
        <button type="button" className="iconbtn ml-auto" aria-label={`Delete section ${s.heading}`} onClick={() => void remove()}>{ICONS.trash}</button>
      </div>
      {s.checkReason && <p className="frow soft text-sm"><b>Check this against the slide:</b> {s.checkReason}</p>}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Heading</span>
        <input className="ta !min-h-0" maxLength={200} value={form.heading} onChange={e => set('heading')(e.target.value)} onBlur={() => void save()} />
      </label>
      <Field label="Paragraphs (a blank line between them)" rows={4} value={form.paragraphs} onChange={set('paragraphs')} onBlur={() => void save()} />
      <Field label="Bullets (one per line)" rows={5} value={form.bullets} onChange={set('bullets')} onBlur={() => void save()} />
      <Field label="Key terms (term: meaning)" rows={3} value={form.terms} onChange={set('terms')} onBlur={() => void save()} />
      {state && <p className="sub text-sm" role="status">{state}</p>}
      {s.tables.length > 0 && <SectionBody section={{ paragraphs: [], bullets: [], keyTerms: [], tables: s.tables }} />}
      {s.figures.map(f => <FigureItem key={f.id} documentId={doc.id} figure={f} />)}
      <Questions label="Questions" questions={s.questions} />
    </section>
  );
}

export function NotesEditor({ doc, sections, others }: { doc: Doc; sections: Section[]; others: OwnerQuestion[] }) {
  return (
    <main className="flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/notes/${doc.subjectId}/${doc.id}`} label="Back to the notes" />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">Edit notes</p>
      </div>
      <h1 className="mt-3">{doc.title}</h1>
      <p className="sub mt-1 mb-2 text-sm">Changes show straight away.</p>
      {sections.length === 0 ? <p className="card sub p-6 text-center">No notes yet</p> : doc.hasPdf && <FindFigures documentId={doc.id} />}
      {sections.map(s => <SectionEditor key={s.id} doc={doc} section={s} />)}
      <div className="mt-6"><Questions label="Other questions" questions={others} /></div>
    </main>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { approveDraft, saveNoteSection } from '@/app/(app)/notes/actions';
import type { Figure } from '@/lib/figures-db';
import type { Draft, NoteSection } from '@/lib/notes-draft';
import { BackLink } from './back-link';
import { FigureItem, FindFigures } from './figures';
import { ICONS } from './notes-icons';
import { PageZoom } from './page-zoom';
import { SectionBody } from './section-body';

type Section = NoteSection & { figures: Figure[] };
type Doc = { id: string; title: string; subjectId: string };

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

// One section, saved when a field loses focus (so pressing Approve saves first).
function SectionEditor({ doc, section: s }: { doc: Doc; section: Section }) {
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
  return (
    <section className="nsec flex flex-col gap-2.5">
      <div className="flex flex-wrap">{s.sourcePages.map(n => <PageZoom key={n} documentId={doc.id} pageNo={n} tag />)}</div>
      {s.checkReason && <p className="frow soft text-sm"><b>Check this:</b> {s.checkReason}</p>}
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
    </section>
  );
}

export function DraftEditor({ doc, job, approved, sections }: { doc: Doc; job: Draft['job']; approved: boolean; sections: Section[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const sources = `/notes/${doc.subjectId}/sources`;

  const approve = async () => {
    setBusy(true);
    setProblem('');
    const r = await approveDraft(doc.id).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem(r?.message ?? 'We could not save that. Nothing was lost, so try again.');
    router.refresh();
  };

  return (
    <main className="flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${doc.subjectId}/${doc.id}`} label="Back to the notes" />
        <p className="sub min-w-0 flex-1 truncate text-sm">Draft notes</p>
        <Link className="btn small" href={sources}>Manage sources</Link>
      </div>
      <h1 className="mt-3">{doc.title}</h1>
      {sections.length === 0 ? (
        <div className="notice mt-3" role="status">
          {ICONS.look}
          <div><b>No draft notes yet</b>Start them from Manage sources once the lecture text is reviewed.</div>
        </div>
      ) : (
        <>
          <p className="sub mt-1 mb-2 text-sm">
            {approved ? 'Approved. Learners see these notes, and your changes show straight away.'
              : job?.status === 'done' ? 'Learners do not see this draft until you approve it.'
                : `Still being written: ${job?.done} of ${job?.total} parts. Finish on Manage sources before you approve.`}
          </p>
          <FindFigures documentId={doc.id} />
          {sections.map(s => <SectionEditor key={s.id} doc={doc} section={s} />)}
          {problem && <p className="frow soft mt-3 text-sm" role="alert">{problem}</p>}
          {!approved && <button type="button" className="btn primary mt-6" disabled={busy || job?.status !== 'done'} onClick={() => void approve()}>{busy ? 'Saving…' : 'Approve notes'}</button>}
        </>
      )}
    </main>
  );
}

'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createSubject } from '@/app/(app)/notes/actions';
import { ADD_EVENT, READ_EVENT } from '@/lib/notes-events';
import { Sheet } from './sheet';
import { UploadPanel } from './upload-panel';
import { useLectureWork } from './use-lecture-work';

// `on` lists the path prefixes that light each tab.
const TABS = {
  subjects: { href: '/', label: 'Subjects', on: ['/', '/path', '/notes'] },
  practice: { href: '/practice', label: 'Practice', on: ['/practice', '/train'] },
};

const DONE_NOTICE_MS = 6000;

// Hidden while a quiz or test is running; they keep their own full-screen layout.
const HIDDEN = ['/quiz', '/test', '/install'];

const ICON = { viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const ICONS = {
  subjects: <svg {...ICON} strokeWidth={1.7}><path d="M3 4.5c2.5-1 5-1 7 .8 2-1.8 4.5-1.8 7-.8v11c-2.5-1-5-1-7 .8-2-1.8-4.5-1.8-7-.8zM10 5.3v11" /></svg>,
  practice: <svg {...ICON} strokeWidth={1.7}><rect x="2.5" y="6.5" width="10.5" height="11" rx="2.2" /><path d="M6 4.2h8a2.2 2.2 0 012.2 2.2v8.1M5.5 12l1.9 1.9 3.1-3.6" /></svg>,
  plus: <svg {...ICON} strokeWidth={2.6}><path d="M10 4v12M4 10h12" /></svg>,
};

function TabLink({ tab, on }: { tab: keyof typeof TABS; on: boolean }) {
  return <Link href={TABS[tab].href} aria-label={TABS[tab].label} aria-current={on ? 'page' : undefined} className="nb">{ICONS[tab]}</Link>;
}

type Step = 'menu' | 'pick' | 'new' | 'pdf';

export function AppNav({ subjects }: { subjects: { id: string; name: string }[] }) {
  const path = usePathname();
  const router = useRouter();
  const sheet = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>('menu');
  const [subjectId, setSubjectId] = useState('');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const [creating, setCreating] = useState(false);
  const work = useLectureWork();
  // Manage sources asks this nav to open Add lecture PDF, or to read a lecture again.
  const latest = useRef<{ toPdf: (id: string) => void; startRead: typeof work.startRead } | null>(null);
  useEffect(() => {
    const add = (e: Event) => { const id = (e as CustomEvent<{ subjectId: string }>).detail.subjectId; latest.current?.toPdf(id); sheet.current?.showModal(); };
    const read = (e: Event) => { const d = (e as CustomEvent<{ id: string; title: string }>).detail; latest.current?.startRead(d.id, d.title); };
    window.addEventListener(ADD_EVENT, add);
    window.addEventListener(READ_EVENT, read);
    return () => { window.removeEventListener(ADD_EVENT, add); window.removeEventListener(READ_EVENT, read); };
  }, []);
  // A finished notice goes by itself after a few seconds, and when the route changes. An error stays until Got it.
  const { phase } = work.reading;
  const { dismissReading } = work;
  useEffect(() => {
    if (phase !== 'done') return;
    const timer = setTimeout(dismissReading, DONE_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [phase, dismissReading]);
  const seenPath = useRef(path);
  useEffect(() => {
    if (seenPath.current === path) return;
    seenPath.current = path;
    if (phase === 'done') dismissReading();
  }, [path, phase, dismissReading]);
  const hidden = HIDDEN.some(p => path === p || path.startsWith(`${p}/`));
  const here = (tab: keyof typeof TABS) => TABS[tab].on.some(p => (p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`)));
  const close = () => sheet.current?.close();
  // An upload in progress keeps its step when the sheet is opened again.
  const open = () => { if (!work.isBusy()) { setStep('menu'); setProblem(''); } sheet.current?.showModal(); };
  const toPdf = (id: string) => { setSubjectId(id); work.resetUpload(); void work.loadInfo(); setStep('pdf'); };
  useEffect(() => { latest.current = { toPdf, startRead: work.startRead }; });
  if (hidden) return null;
  const heading = step === 'menu' ? 'Add something' : step === 'new' ? 'New subject' : 'Add a lecture PDF';
  const subjectName = subjects.find(s => s.id === subjectId)?.name;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setProblem('');
    try {
      const r = await createSubject(name);
      if (!r.ok) return setProblem(r.message);
      setName('');
      close();
      router.push(`/path/${r.subjectId}`);
      router.refresh();
    } catch {
      setProblem('We could not add that subject. Your files are safe, so try again.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <nav aria-label="Main" className="bnav">
        <TabLink tab="subjects" on={here('subjects')} />
        <button type="button" className="plus" aria-label="Add a subject or lecture PDF" aria-haspopup="dialog" onClick={open}>{ICONS.plus}</button>
        <TabLink tab="practice" on={here('practice')} />
      </nav>
      {work.reading.phase !== 'idle' && (
        <div className="rstatus" role="status">
          {work.reading.phase === 'reading' ? (
            <>
              <p className="font-bold">{work.reading.title}</p>
              <p className="sub text-sm">{work.reading.label}</p>
              <div className="pbar mt-2" role="progressbar" aria-label="Reading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={work.reading.percent}><i style={{ width: `${work.reading.percent}%` }} /></div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm"><b>{work.reading.title}</b><br />{work.reading.text}</p>
              <button type="button" className="btn small" onClick={work.dismissReading}>Got it</button>
            </div>
          )}
        </div>
      )}
      <Sheet dialogRef={sheet} label={heading}>
        <h2>{heading}</h2>
        {step === 'menu' && (
          <>
            <button type="button" className="opt" onClick={() => { setName(''); setProblem(''); setStep('new'); }}>New subject</button>
            <button type="button" className="opt" disabled={subjects.length === 0} onClick={() => (subjects.length > 1 ? setStep('pick') : toPdf(subjects[0].id))}>Add lecture PDF</button>
            {subjects.length === 0 && <p className="sub text-sm mt-2">Make a subject first, then add its lecture PDFs.</p>}
            <button type="button" className="btn mt-4" onClick={close}>Cancel</button>
          </>
        )}
        {step === 'pick' && (
          <>
            <p className="sub text-sm">Which subject is it for?</p>
            {subjects.map(s => <button key={s.id} type="button" className="opt" onClick={() => toPdf(s.id)}>{s.name}</button>)}
            <button type="button" className="btn mt-4" onClick={() => setStep('menu')}>Back</button>
          </>
        )}
        {step === 'new' && (
          <form onSubmit={create}>
            <label className="sub text-sm" htmlFor="subject-name">Name</label>
            <input id="subject-name" className="tfield" value={name} maxLength={60} autoComplete="off" placeholder="For example, Cell biology" onChange={e => setName(e.target.value)} />
            {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" className="btn" onClick={() => setStep('menu')}>Back</button>
              <button type="submit" className="btn primary" disabled={creating || name.trim() === ''}>{creating ? 'Adding…' : 'Create subject'}</button>
            </div>
          </form>
        )}
        {step === 'pdf' && (
          <>
            {subjectName && <p className="sub text-sm">For {subjectName}</p>}
            <UploadPanel
              info={work.info} infoError={work.infoError} upload={work.upload} reading={work.reading}
              onFile={f => void work.choose(f, subjectId)} onReset={work.resetUpload} onRetryInfo={() => void work.loadInfo()}
              onRead={work.startRead} onClose={close}
              onOpenPath={() => { close(); router.push(`/path/${subjectId}`); }}
            />
          </>
        )}
      </Sheet>
    </>
  );
}

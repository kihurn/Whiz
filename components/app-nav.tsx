'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { NEXT_STEP, Sheet } from './sheet';

// `on` lists the path prefixes that light each tab.
const TABS = {
  subjects: { href: '/', label: 'Subjects', on: ['/', '/path'] },
  practice: { href: '/practice', label: 'Practice', on: ['/practice', '/train'] },
};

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
const NOTICE = {
  new: 'Adding a subject by name arrives in the next step. Your subjects are safe.',
  pdf: 'Adding a lecture PDF arrives in the next step. Your subjects are safe.',
};

export function AppNav({ subjects }: { subjects: { id: string; name: string }[] }) {
  const path = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>('menu');
  if (HIDDEN.some(p => path === p || path.startsWith(`${p}/`))) return null;
  const here = (tab: keyof typeof TABS) => TABS[tab].on.some(p => (p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`)));
  const open = () => { setStep('menu'); sheet.current?.showModal(); };
  const close = () => sheet.current?.close();
  const heading = step === 'menu' ? 'Add something' : step === 'pick' ? 'Add a lecture PDF' : step === 'new' ? 'New subject' : 'Add a lecture PDF';
  return (
    <>
      <nav aria-label="Main" className="bnav">
        <TabLink tab="subjects" on={here('subjects')} />
        <button type="button" className="plus" aria-label="Add a subject or lecture PDF" aria-haspopup="dialog" onClick={open}>{ICONS.plus}</button>
        <TabLink tab="practice" on={here('practice')} />
      </nav>
      <Sheet dialogRef={sheet} label={heading}>
        <h2>{heading}</h2>
        {step === 'menu' && (
          <>
            <button type="button" className="opt" onClick={() => setStep('new')}>New subject</button>
            <button type="button" className="opt" onClick={() => setStep(subjects.length > 1 ? 'pick' : 'pdf')}>Add lecture PDF</button>
            <button type="button" className="btn mt-4" onClick={close}>Cancel</button>
          </>
        )}
        {step === 'pick' && (
          <>
            <p className="sub text-sm">Which subject is it for?</p>
            {subjects.map(s => <button key={s.id} type="button" className="opt" onClick={() => setStep('pdf')}>{s.name}</button>)}
            <button type="button" className="btn mt-4" onClick={() => setStep('menu')}>Back</button>
          </>
        )}
        {(step === 'new' || step === 'pdf') && (
          <>
            <p className="font-bold">{NEXT_STEP}</p>
            <p className="sub text-sm">{NOTICE[step]}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" className="btn" onClick={() => setStep('menu')}>Back</button>
              <button type="button" className="btn primary" onClick={close}>Got it</button>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

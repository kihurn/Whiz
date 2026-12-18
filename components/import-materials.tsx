'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { importStudyMaterials } from '@/app/(app)/notes/actions';
import { CLAUDE_BONUS_QUESTIONS_PROMPT, parseImportedPack } from '@/lib/import-materials';

export type TargetLecture = { id: string; title: string; pages: number };

type ParsedStageSummary = {
  key: string;
  chapter?: string | null;
  title: string;
};

type ParsedPreview = ReturnType<typeof parseImportedPack>;
type OkPreview = Extract<ParsedPreview, { ok: true }>;

function resolveEffectiveMode(
  isMultiStage: boolean,
  isQuestionsOnlyPack: boolean,
  effectiveTarget: string,
  mode: 'replace' | 'append',
): 'replace' | 'append' {
  if (isMultiStage || isQuestionsOnlyPack) return 'append';
  return effectiveTarget === 'new' ? 'append' : mode;
}

function submitLabel(busy: boolean, isQuestionsOnlyPack: boolean): string {
  if (busy) return 'Importing…';
  return isQuestionsOnlyPack ? 'Add bonus questions' : 'Save notes & questions';
}

function buildStageSummaries(stages: OkPreview['pack']['stages']): ParsedStageSummary[] {
  const seen = new Map<string, number>();
  return stages.map((st, idx) => {
    const label = st.title || `Stage ${idx + 1}`;
    const base = `${st.chapter ?? 'no-ch'}:${label}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return {
      key: `${base}#${count}`,
      chapter: st.chapter,
      title: label,
    };
  });
}

function MethodPicker({
  method,
  onChange,
}: Readonly<{ method: 'llm' | 'pdf'; onChange: (value: 'llm' | 'pdf') => void }>) {
  return (
    <section className="card px-4 py-3.5" aria-labelledby="method-pick-h">
      <h2 id="method-pick-h" className="text-[1.05rem]">Choose how to add study material</h2>
      <div className="choices across mt-2.5">
        <label className="choice">
          <input type="radio" name="add-method" checked={method === 'llm'} onChange={() => onChange('llm')} />
          <span className="font-bold">LLM / JSON import</span>
          <span className="sub text-xs">Recommended</span>
        </label>
        <label className="choice">
          <input type="radio" name="add-method" checked={method === 'pdf'} onChange={() => onChange('pdf')} />
          <span className="font-bold">PDF upload</span>
          <span className="sub text-xs">Unavailable</span>
        </label>
      </div>
    </section>
  );
}

function PdfUnavailableNotice({ onSwitchToLlm }: Readonly<{ onSwitchToLlm: () => void }>) {
  return (
    <section className="card flex flex-col gap-3 px-4 py-4" aria-labelledby="pdf-unavail-h">
      <div className="notice">
        <svg viewBox="0 0 20 20" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 6.5v4.5M10 13.8h.01" />
        </svg>
        <div>
          <b id="pdf-unavail-h">PDF rendering &amp; auto-generation is not available right now</b>
          <p className="mt-1">
            Generating notes and questions directly from uploaded PDFs is slower and not as accurate or thorough as generating them with Claude or Google AI Studio.
          </p>
          <p className="mt-1.5">
            Use the <b>LLM / JSON import</b> method to add your slides instead—it lets the AI write each stage title, cleaner tables, and stronger questions in one step.
          </p>
        </div>
      </div>
      <button type="button" className="btn primary" onClick={onSwitchToLlm}>
        Use LLM / JSON import
      </button>
    </section>
  );
}

function PromptStepCard({
  promptTemplate,
  copiedWhich,
  activePreviewPrompt,
  onCopy,
}: Readonly<{
  promptTemplate: string;
  copiedWhich: 'chapter' | 'bonus' | null;
  activePreviewPrompt: 'chapter' | 'bonus';
  onCopy: (which: 'chapter' | 'bonus') => void;
}>) {
  return (
    <section className="card px-4 py-3.5" aria-labelledby="llm-prompt-h">
      <h2 id="llm-prompt-h" className="text-[1.05rem]">1. Ask Claude or Google AI Studio</h2>
      <p className="sub mt-1 text-sm">
        Turn off Google Search grounding in AI Studio so questions stay 100% locked to your slides. Run <b>Step 1</b> with your PDF first, then reply in the same chat with <b>Step 2</b> to bulk-add 20 extra questions per stage.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn primary small whitespace-nowrap"
          onClick={() => onCopy('chapter')}
        >
          {copiedWhich === 'chapter' ? 'Copied Step 1!' : '1. Copy Chapter Prompt'}
        </button>
        <button
          type="button"
          className="btn small whitespace-nowrap"
          onClick={() => onCopy('bonus')}
        >
          {copiedWhich === 'bonus' ? 'Copied Step 2!' : '2. Copy +20 Questions Prompt'}
        </button>
      </div>
      <details className="mt-2.5">
        <summary className="link !min-h-9 text-sm">
          View {activePreviewPrompt === 'chapter' ? 'Step 1 (Chapter + 10 Qs)' : 'Step 2 (+20 Bulk Questions)'} prompt
        </summary>
        <pre className="mt-2 max-h-60 overflow-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-subtle)] p-3 text-xs leading-relaxed whitespace-pre-wrap">
          {activePreviewPrompt === 'chapter' ? promptTemplate : CLAUDE_BONUS_QUESTIONS_PROMPT}
        </pre>
      </details>
    </section>
  );
}

function MultiStagePreviewBanner({
  preview,
  isQuestionsOnlyPack,
}: Readonly<{ preview: OkPreview; isQuestionsOnlyPack: boolean }>) {
  const summaries = buildStageSummaries(preview.pack.stages);
  return (
    <div className="frow text-sm">
      <b>
        {isQuestionsOnlyPack
          ? `Bulk question pack detected (${preview.stats.stages} stages)`
          : `Multiple stages detected (${preview.stats.stages})`}
      </b>
      <span className="sub">
        {isQuestionsOnlyPack
          ? 'Matching chapters & stage titles will automatically receive these new questions:'
          : 'Each stage will be created or updated automatically and grouped by chapter:'}
      </span>
      <ul className="mt-1.5 list-disc pl-5 text-xs">
        {summaries.map(st => (
          <li key={st.key}>
            {st.chapter ? <span className="sub">{st.chapter} · </span> : null}
            {st.title}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ImportMaterials({
  subjectId,
  lectures,
  promptTemplate,
}: Readonly<{
  subjectId: string;
  lectures: TargetLecture[];
  promptTemplate: string;
}>) {
  const router = useRouter();
  const [method, setMethod] = useState<'llm' | 'pdf'>('llm');
  const [target, setTarget] = useState<string>('new');
  const [mode, setMode] = useState<'replace' | 'append'>('append');
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [copiedWhich, setCopiedWhich] = useState<'chapter' | 'bonus' | null>(null);
  const [activePreviewPrompt, setActivePreviewPrompt] = useState<'chapter' | 'bonus'>('chapter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseImportedPack(rawJson, { shuffleOptions: false });
  }, [rawJson]);

  const isMultiStage = Boolean(preview?.ok && preview.stats.stages > 1);
  const isQuestionsOnlyPack = Boolean(
    preview?.ok && preview.stats.sections === 0 && preview.stats.questions > 0,
  );
  const effectiveTarget = isMultiStage ? 'new' : target;
  // Auto-use 'append' for multi-stage or Turn 2 bonus question packs so existing stages keep their notes
  const effectiveMode = resolveEffectiveMode(isMultiStage, isQuestionsOnlyPack, effectiveTarget, mode);

  const copyPrompt = async (which: 'chapter' | 'bonus') => {
    const text = which === 'chapter' ? promptTemplate : CLAUDE_BONUS_QUESTIONS_PROMPT;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhich(which);
      setActivePreviewPrompt(which);
      setTimeout(() => setCopiedWhich(null), 2500);
    } catch {
      setCopiedWhich(null);
    }
  };

  const readFile = async (file: File) => {
    setError('');
    setFileName(file.name);
    const text = await file.text();
    setRawJson(text);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (!preview?.ok) {
      setError(preview?.ok === false ? preview.message : 'Paste the JSON output from your LLM first.');
      return;
    }
    setBusy(true);
    try {
      const r = await importStudyMaterials({
        subjectId,
        targetDocumentId: effectiveTarget === 'new' ? null : effectiveTarget,
        mode: effectiveMode,
        rawJson,
        fileName,
      });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      router.push(r.stageCount > 1 ? `/notes/${subjectId}` : `/notes/${subjectId}/${r.documentId}`);
      router.refresh();
    } catch {
      setError('Could not save those materials. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <MethodPicker method={method} onChange={setMethod} />

      {method === 'pdf' ? (
        <PdfUnavailableNotice onSwitchToLlm={() => setMethod('llm')} />
      ) : (
        <>
          <PromptStepCard
            promptTemplate={promptTemplate}
            copiedWhich={copiedWhich}
            activePreviewPrompt={activePreviewPrompt}
            onCopy={which => void copyPrompt(which)}
          />

          <form onSubmit={submit} className="card flex flex-col gap-4 px-4 py-4">
            <h2 className="text-[1.05rem]">2. Plug materials into this subject</h2>

            {lectures.length > 0 && !isMultiStage && (
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-bold">Destination</span>
                <select
                  className="min-h-11 rounded-xl border-2 border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[15px]"
                  value={effectiveTarget}
                  onChange={e => setTarget(e.target.value)}
                >
                  <option value="new">+ Create or match stages automatically (recommended)</option>
                  {lectures.map(l => (
                    <option key={l.id} value={l.id}>
                      Existing lecture: {l.title} ({l.pages} slides)
                    </option>
                  ))}
                </select>
              </label>
            )}

            {isMultiStage && preview?.ok && (
              <MultiStagePreviewBanner preview={preview} isQuestionsOnlyPack={isQuestionsOnlyPack} />
            )}

            {effectiveTarget !== 'new' && !isQuestionsOnlyPack && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-sm font-bold">If this lecture already has notes or questions</legend>
                <div className="choices across">
                  <label className="choice">
                    <input type="radio" name="import-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                    <span>Replace existing</span>
                  </label>
                  <label className="choice">
                    <input type="radio" name="import-mode" checked={mode === 'append'} onChange={() => setMode('append')} />
                    <span>Add to existing</span>
                  </label>
                </div>
              </fieldset>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="import-json" className="text-sm font-bold">JSON output from your LLM</label>
                <label className="link !min-h-9 cursor-pointer text-sm">
                  <span>Choose .json file</span>
                  <input
                    type="file"
                    accept=".json,application/json,text/plain"
                    className="sr-only"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void readFile(f);
                    }}
                  />
                </label>
              </div>
              {fileName && <p className="sub text-xs">Loaded file: {fileName}</p>}
              <textarea
                id="import-json"
                className="ta font-mono text-xs"
                rows={10}
                placeholder={'{\n  "stages": [\n    {\n      "chapter": "Chapter 1: ...",\n      "title": "...",\n      "sections": [...],\n      "questions": [...],\n      "flashcards": [...]\n    }\n  ]\n}'}
                value={rawJson}
                onChange={e => { setRawJson(e.target.value); setError(''); }}
              />
            </div>

            {preview?.ok && (
              <output className="frow block text-sm tabular-nums">
                <b>Ready to import</b>
                {preview.stats.chapters > 0 && <>{preview.stats.chapters} {preview.stats.chapters === 1 ? 'chapter' : 'chapters'} <span aria-hidden="true">·</span>{' '}</>}
                {preview.stats.stages} {preview.stats.stages === 1 ? 'stage' : 'stages'} <span aria-hidden="true">·</span>{' '}
                {preview.stats.sections} note {preview.stats.sections === 1 ? 'section' : 'sections'} <span aria-hidden="true">·</span>{' '}
                {preview.stats.questions} quiz {preview.stats.questions === 1 ? 'question' : 'questions'} <span aria-hidden="true">·</span>{' '}
                {preview.stats.flashcards} {preview.stats.flashcards === 1 ? 'flashcard' : 'flashcards'}
              </output>
            )}

            {preview?.ok === false && (
              <output className="frow soft block text-sm">{preview.message}</output>
            )}

            {error && <p className="frow soft text-sm" role="alert">{error}</p>}

            <button
              type="submit"
              className="btn primary"
              disabled={busy || !preview?.ok}
            >
              {submitLabel(busy, isQuestionsOnlyPack)}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
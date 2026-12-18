'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { renameSubject } from '@/app/(app)/notes/actions';

export function RenameSubjectCard({ subjectId, initialName }: Readonly<{ subjectId: string; initialName: string }>) {
    const router = useRouter();
    const [name, setName] = useState(initialName);
    const [savedName, setSavedName] = useState(initialName);
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

    const trimmed = name.trim();
    const unchanged = trimmed === savedName;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !trimmed || unchanged) return;
        setBusy(true);
        setStatus(null);
        try {
            const res = await renameSubject(subjectId, trimmed);
            if (!res.ok) {
                setStatus({ kind: 'err', text: res.message });
                return;
            }
            setName(res.name);
            setSavedName(res.name);
            setStatus({ kind: 'ok', text: 'Subject name updated.' });
            router.refresh();
        } catch {
            setStatus({ kind: 'err', text: 'Could not rename subject. Check your connection and try again.' });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="card flex flex-col gap-3 px-4 py-3.5" aria-labelledby="rename-subject-h">
            <div>
                <h2 id="rename-subject-h" className="text-[1.05rem]">Subject name</h2>
                <p className="sub mt-0.5 text-xs">
                    Rename this subject anytime. Chapter and stage titles stay locked to your imported slides.
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <input
                    type="text"
                    aria-label="Subject name"
                    maxLength={60}
                    className="min-h-11 min-w-[12rem] flex-1 rounded-xl border-2 border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[15px]"
                    value={name}
                    onChange={e => {
                        setName(e.target.value);
                        if (status) setStatus(null);
                    }}
                />
                <button
                    type="submit"
                    className="btn small primary whitespace-nowrap"
                    disabled={busy || !trimmed || unchanged}
                >
                    {busy ? 'Saving…' : 'Save name'}
                </button>
            </div>
            {status && (
                <output className={`block text-xs font-semibold ${status.kind === 'ok' ? 'text-[var(--green-ink)]' : 'sub'}`}>
                    {status.text}
                </output>
            )}
        </form>
    );
}
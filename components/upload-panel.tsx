'use client';

import { CAP, MB, STORAGE_FULL, storageMeter } from '@/lib/notes-rules';
import { REJECT_CHIP, type UploadState } from '@/lib/upload-flow';
import type { Info, Reading } from './use-lecture-work';

const mb = (n: number) => Math.round(n / MB);

export function UploadPanel({ info, infoError, upload, reading, onFile, onReset, onRetryInfo, onRead, onOpenPath, onClose }: {
  info: Info | null; infoError: boolean; upload: UploadState; reading: Reading;
  onFile: (f: File) => void; onReset: () => void; onRetryInfo: () => void; onRead: (id: string, title: string) => void; onOpenPath: () => void; onClose: () => void;
}) {
  if (infoError) {
    return (
      <>
        <p className="sub text-sm">We could not check your storage. Your files are safe. Check your connection and try again.</p>
        <button type="button" className="btn primary mt-4" onClick={onRetryInfo}>Try again</button>
      </>
    );
  }
  if (!info) return <p className="sub text-sm mt-3" role="status">Checking your storage…</p>;
  const meter = storageMeter(info.used);
  const full = meter.state === 'full';
  const working = upload.phase === 'checking' || upload.phase === 'uploading' || upload.phase === 'saving';
  return (
    <>
      <div className="frow">
        <div className="flex items-baseline justify-between gap-3"><b>Storage</b><span className="sub text-sm">{mb(info.used)} MB of {mb(CAP)} MB used</span></div>
        <div className={`pbar mt-2 ${meter.state === 'almost' || full ? 'warn' : ''}`} role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={meter.percent}><i style={{ width: `${meter.percent}%` }} /></div>
      </div>

      {upload.phase === 'idle' && (
        <>
          {full ? (
            <p className="frow soft text-sm">{STORAGE_FULL}</p>
          ) : (
            <label className="pick">
              <input type="file" accept="application/pdf,.pdf" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
              <b>Choose a PDF</b>
              <span className="sub text-sm">PDF only, up to 30 MB. {Math.max(0, mb(CAP - info.used))} MB left.</span>
            </label>
          )}
          <p className="sub text-sm mt-3">Have PowerPoint slides? Save or export them as a PDF first.</p>
          {info.unread.length > 0 && reading.phase !== 'reading' && info.unread.map(d => (
            <div key={d.id} className="frow">
              <b>{d.title}</b>
              <p className="sub text-sm">Not fully read yet. {d.pages} pages.</p>
              <button type="button" className="btn small mt-2" onClick={() => onRead(d.id, d.title)}>Read it now</button>
            </div>
          ))}
        </>
      )}

      {working && (
        <div className="frow" role="status">
          <b>{upload.name}</b>
          <p className="mt-1"><span className="chip">{upload.phase === 'uploading' ? `Uploading ${upload.percent}%` : upload.phase === 'saving' ? 'Saving' : 'Checking'}</span></p>
          <div className="pbar mt-2" role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={upload.percent}><i style={{ width: `${upload.percent}%` }} /></div>
        </div>
      )}

      {upload.phase === 'rejected' && (
        <div className="frow soft">
          <b>{upload.name}</b>
          <p className="mt-1"><span className="chip check">{REJECT_CHIP[upload.code]}</span></p>
          <p className="text-sm mt-2">{upload.message}</p>
          <button type="button" className="btn small mt-3" onClick={onReset}>Choose another file</button>
        </div>
      )}

      {upload.phase === 'error' && (
        <div className="frow soft">
          <b>{upload.name}</b>
          <p className="mt-1"><span className="chip check">Upload paused</span></p>
          <p className="text-sm mt-2">{upload.message}</p>
          <button type="button" className="btn small primary mt-3" onClick={onReset}>Try again</button>
        </div>
      )}

      {upload.phase === 'done' && (
        <div className="frow">
          <b>{upload.title}</b>
          <p className="mt-1"><span className="chip ok">Added as a stage</span></p>
          {reading.phase === 'reading' && (
            <div role="status" className="mt-2">
              <p className="text-sm">{reading.label}</p>
              <div className="pbar mt-1" role="progressbar" aria-label="Reading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={reading.percent}><i style={{ width: `${reading.percent}%` }} /></div>
            </div>
          )}
          {reading.phase !== 'reading' && reading.phase !== 'idle' && <p className="text-sm mt-2" role="status">{reading.text}</p>}
          <button type="button" className="btn small mt-3" onClick={onReset}>Add another</button>
        </div>
      )}

      <div className={`mt-4 grid gap-3 ${upload.phase === 'done' ? 'grid-cols-2' : ''}`}>
        <button type="button" className="btn" onClick={onClose}>{working ? 'Close' : 'Done'}</button>
        {upload.phase === 'done' && <button type="button" className="btn primary" onClick={onOpenPath}>Open the path</button>}
      </div>
    </>
  );
}

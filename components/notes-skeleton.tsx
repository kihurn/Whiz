// Notes screens while they load: same shape, calm pulse, one text line for screen readers.
const wrap = 'flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6';

function Row() {
  return (
    <div className="lec items-center pointer-events-none" aria-hidden="true">
      <span className="sk h-11 w-9 flex-none" />
      <span className="flex flex-1 flex-col gap-2"><span className="sk h-4 w-3/5" /><span className="sk h-3 w-2/5" /></span>
    </div>
  );
}

export function ListSkeleton({ title, line }: { title: string; line: string }) {
  return (
    <main className={wrap} aria-busy="true">
      <div aria-hidden="true"><span className="sk h-5 w-1/3" /></div>
      <h1>{title}</h1>
      <p className="sub text-sm" role="status">{line}</p>
      {title === 'Manage sources' && <div className="sk h-24" aria-hidden="true" />}
      <Row /><Row /><Row />
    </main>
  );
}

export function NoteSkeleton() {
  return (
    <main className={wrap} aria-busy="true">
      <div aria-hidden="true"><span className="sk h-5 w-1/3" /></div>
      <div className="sk h-9 w-2/3" aria-hidden="true" />
      <div className="sk h-12" aria-hidden="true" />
      <p className="sub text-sm" role="status">Loading your notes…</p>
      <div className="flex gap-2 overflow-hidden" aria-hidden="true">{[0, 1, 2, 3].map(i => <span key={i} className="sk h-11 w-24 flex-none !rounded-full" />)}</div>
      {[0, 1].map(i => (
        <div key={i} className="card flex flex-col gap-3 p-4" aria-hidden="true">
          <span className="sk h-3.5 w-1/3" /><span className="sk h-5 w-3/5" /><span className="sk h-36" /><span className="sk h-3 w-11/12" /><span className="sk h-3 w-2/3" />
        </div>
      ))}
    </main>
  );
}

export function ReviewSkeleton() {
  return (
    <main className={wrap} aria-busy="true">
      <div aria-hidden="true"><span className="sk h-5 w-1/3" /></div>
      <h1>Review</h1>
      <p className="sub text-sm" role="status">Opening the lecture…</p>
      <div className="sk h-24" aria-hidden="true" />
      <div className="grid gap-3.5 min-[720px]:grid-cols-2" aria-hidden="true"><div className="sk h-64" /><div className="sk h-64" /></div>
    </main>
  );
}

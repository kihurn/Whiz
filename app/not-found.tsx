import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 p-4 pt-[calc(16px+env(safe-area-inset-top))]">
      <h1 className="text-[1.3rem]">We couldn&rsquo;t find that</h1>
      <p className="sub">The page may have moved. Your subjects are safe.</p>
      <Link href="/" className="btn primary">Back to subjects</Link>
    </main>
  );
}

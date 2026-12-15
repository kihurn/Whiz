import Link from 'next/link';

export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="back" aria-label={label}>&larr;</Link>;
}

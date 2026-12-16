import Link from 'next/link';

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

// Notes opens the learner's Lecture notes; Sources (owner only) opens Manage sources.
export function PathPills({ subjectId, owner }: { subjectId: string; owner: boolean }) {
  return (
    <div className="flex gap-2.5">
      <Link href={`/notes/${subjectId}`} className="tpill">
        <svg viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M5 2.5h6.5L15.5 6.5V17.5H5zM7.5 10h5M7.5 13h5" /></svg>Notes
      </Link>
      {owner && (
        <Link href={`/notes/${subjectId}/sources`} className="tpill">
          <svg viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M10 14V4.5M6 8.2l4-4 4 4M4.5 16h11" /></svg>Sources
        </Link>
      )}
    </div>
  );
}

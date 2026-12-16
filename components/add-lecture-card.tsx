import Link from 'next/link';
import { ICONS } from './notes-icons';

// A short path invites more study material for this subject.
export function AddLectureCard({ subjectId }: { subjectId: string }) {
  return (
    <div className="lec addmore mx-4 mt-4 !w-auto">
      <div className="body">
        <b>Add more study material to grow this path</b>
        <p className="sub mt-1 text-sm">Each lecture you import becomes a stage on this path.</p>
        <div className="acts">
          <Link href={`/notes/${subjectId}/import`} className="btn small primary flex items-center gap-2">
            {ICONS.up}Add study material
          </Link>
        </div>
      </div>
    </div>
  );
}

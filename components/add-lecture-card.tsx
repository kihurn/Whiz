'use client';

import { ICONS } from './notes-icons';
import { ADD_EVENT } from '@/lib/notes-events';

// A short path asks for more lectures: opens the + sheet at Add lecture PDF for this subject.
export function AddLectureCard({ subjectId }: { subjectId: string }) {
  return (
    <div className="lec addmore mx-4 mt-4 !w-auto">
      <div className="body">
        <b>Add more lecture slides to get more stages</b>
        <p className="sub mt-1 text-sm">Each lecture PDF you add becomes a stage on this path.</p>
        <div className="acts">
          <button type="button" className="btn small primary flex items-center gap-2" onClick={() => window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: { subjectId } }))}>
            {ICONS.up}Add lecture
          </button>
        </div>
      </div>
    </div>
  );
}

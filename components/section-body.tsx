import type { ReactNode } from 'react';
import type { Body } from '@/lib/notes-gen';

const normTerm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Renders inline `->` / `→` sequences nicely and highlights short `Lead-in: rest` labels safely without HTML injection.
function formatInline(line: string): ReactNode {
  const arrowParts = line.split(/->|→/).map(part => part.trim()).filter(Boolean);
  if (arrowParts.length >= 3) {
    return (
      <span className="notes-flow">
        {arrowParts.map((part, idx) => (
          <span key={idx} className="notes-step">
            {idx > 0 && <span className="notes-arrow" aria-hidden="true">→</span>}
            <span>{part}</span>
          </span>
        ))}
      </span>
    );
  }
  const colon = line.indexOf(':');
  if (colon > 1 && colon <= 44) {
    const head = line.slice(0, colon);
    const rest = line.slice(colon + 1).trimStart();
    if (rest && !/[.!?]/.test(head)) {
      return (
        <>
          <strong className="notes-lead">{head}:</strong> {rest}
        </>
      );
    }
  }
  return line;
}

// The written part of one notes section: 'card' for modal sheets, 'document' for continuous whole-page notes.
export function SectionBody({ section: s, variant = 'card' }: { section: Body; variant?: 'card' | 'document' }) {
  const terms = s.keyTerms.filter(
    k => k.term.trim() && k.definition.trim() && normTerm(k.term) !== normTerm(k.definition),
  );
  const rootClass = variant === 'document' ? 'nbody notes-flowbody' : 'card nbody px-4 py-3';

  return (
    <div className={rootClass}>
      {s.paragraphs.map((p, i) => (
        <p key={i}>{formatInline(p)}</p>
      ))}
      {s.bullets.length > 0 && (
        <ul>
          {s.bullets.map((b, i) => (
            <li key={i}>{formatInline(b)}</li>
          ))}
        </ul>
      )}
      {terms.length > 0 && (
        <dl className="notes-terms">
          {terms.map((k, i) => (
            <div key={i} className="notes-term">
              <dt>{k.term}</dt>
              <dd>{k.definition}</dd>
            </div>
          ))}
        </dl>
      )}
      {s.tables.map((t, i) => (
        <div key={i} className="scroll w-full overflow-x-auto">
          <table className="notes-table w-max min-w-full border-collapse tabular-nums">
            <thead>
              <tr>
                {t.headers.map((h, j) => (
                  <th
                    key={j}
                    scope="col"
                    className="break-normal [word-break:normal] [overflow-wrap:normal] first:min-w-[8.5rem] [&:not(:first-child)]:min-w-[13rem]"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, j) => (
                <tr key={j}>
                  {r.map((c, k) => (
                    <td
                      key={k}
                      className="break-normal [word-break:normal] [overflow-wrap:normal] first:min-w-[8.5rem] first:max-w-[11rem] [&:not(:first-child)]:min-w-[13rem] [&:not(:first-child)]:max-w-[18rem]"
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

import type { ReactNode } from 'react';
import type { Body } from '@/lib/notes-gen';

const normTerm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function withStableKeys<T>(items: readonly T[], signature: (item: T) => string) {
  const counts = new Map<string, number>();
  return items.map(item => {
    const base = signature(item);
    const seen = (counts.get(base) ?? 0) + 1;
    counts.set(base, seen);
    return { key: `${base}#${seen}`, item };
  });
}

// Renders inline `->` / `→` sequences nicely and highlights short `Lead-in: rest` labels safely without HTML injection.
function formatInline(line: string): ReactNode {
  const arrowParts = line.split(/->|→/).map(part => part.trim()).filter(Boolean);
  if (arrowParts.length >= 3) {
    const keyedParts = withStableKeys(arrowParts, part => part);
    return (
      <span className="notes-flow">
        {keyedParts.map(({ key, item: part }) => (
          <span key={key} className="notes-step">
            {key !== keyedParts[0].key && <span className="notes-arrow" aria-hidden="true">→</span>}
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
export function SectionBody({ section: s, variant = 'card' }: Readonly<{ section: Body; variant?: 'card' | 'document' }>) {
  const terms = s.keyTerms.filter(
    k => k.term.trim() && k.definition.trim() && normTerm(k.term) !== normTerm(k.definition),
  );
  const rootClass = variant === 'document' ? 'nbody notes-flowbody' : 'card nbody px-4 py-3';
  const paragraphs = withStableKeys(s.paragraphs, p => p);
  const bullets = withStableKeys(s.bullets, b => b);
  const keyedTerms = withStableKeys(terms, k => `${k.term}:${k.definition}`);
  const keyedTables = withStableKeys(s.tables, t => `${t.headers.join('|')}:${t.rows.length}`);

  return (
    <div className={rootClass}>
      {paragraphs.map(({ key, item: p }) => (
        <p key={key}>{formatInline(p)}</p>
      ))}
      {bullets.length > 0 && (
        <ul>
          {bullets.map(({ key, item: b }) => (
            <li key={key}>{formatInline(b)}</li>
          ))}
        </ul>
      )}
      {keyedTerms.length > 0 && (
        <dl className="notes-terms">
          {keyedTerms.map(({ key, item: k }) => (
            <div key={key} className="notes-term">
              <dt>{k.term}</dt>
              <dd>{k.definition}</dd>
            </div>
          ))}
        </dl>
      )}
      {keyedTables.map(({ key: tableKey, item: t }) => {
        const headers = withStableKeys(t.headers, h => h);
        const rows = withStableKeys(t.rows, r => r.join('|'));
        return (
          <div key={tableKey} className="scroll w-full overflow-x-auto">
            <table className="notes-table w-max min-w-full border-collapse tabular-nums">
              <thead>
                <tr>
                  {headers.map(({ key: headerKey, item: h }) => (
                    <th
                      key={headerKey}
                      scope="col"
                      className="break-normal [word-break:normal] [overflow-wrap:normal] first:min-w-[8.5rem] [&:not(:first-child)]:min-w-[13rem]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ key: rowKey, item: r }) => {
                  const cells = withStableKeys(r, c => c);
                  return (
                    <tr key={rowKey}>
                      {cells.map(({ key: cellKey, item: c }) => (
                        <td
                          key={cellKey}
                          className="break-normal [word-break:normal] [overflow-wrap:normal] first:min-w-[8.5rem] first:max-w-[11rem] [&:not(:first-child)]:min-w-[13rem] [&:not(:first-child)]:max-w-[18rem]"
                        >
                          {c}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

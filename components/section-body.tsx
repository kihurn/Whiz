import type { Body } from '@/lib/notes-gen';

// The written part of one notes section.
export function SectionBody({ section: s }: { section: Body }) {
  return (
    <div className="card nbody px-4 py-3">
      {s.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      {s.bullets.length > 0 && <ul>{s.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
      {s.keyTerms.length > 0 && <dl>{s.keyTerms.map((k, i) => <div key={i}><dt>{k.term}</dt><dd>{k.definition}</dd></div>)}</dl>}
      {s.tables.map((t, i) => (
        <div key={i} className="scroll">
          <table>
            <thead><tr>{t.headers.map((h, j) => <th key={j} scope="col">{h}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

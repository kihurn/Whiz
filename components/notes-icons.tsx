// Small line icons for the notes screens. Decorative: the words beside them say everything.
const P = { viewBox: '0 0 20 20', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const ICONS = {
  check: <svg {...P}><path d="M4 10.5l4 4 8-9" /></svg>,
  look: <svg {...P}><circle cx="8.5" cy="8.5" r="5" /><path d="M12.3 12.3L17 17" /></svg>,
  doc: <svg {...P}><path d="M5 2.5h6.5L15.5 6.5V17.5H5zM7.5 10h5M7.5 13h5" /></svg>,
  zoom: <svg {...P}><circle cx="8.5" cy="8.5" r="5" /><path d="M12.3 12.3L17 17M6.5 8.5h4M8.5 6.5v4" /></svg>,
  edit: <svg {...P}><path d="M3.5 16.5l.8-3.6L13 4.2a1.6 1.6 0 012.3 0l.5.5a1.6 1.6 0 010 2.3l-8.7 8.7z" /></svg>,
  trash: <svg {...P}><path d="M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6M8.5 9v5M11.5 9v5" /></svg>,
  up: <svg {...P}><path d="M10 14V4.5M6 8.2l4-4 4 4M4.5 16h11" /></svg>,
  spark: <svg {...P}><path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6z" /></svg>,
};

// A small seedling on two cards, for the empty states.
export function Seed() {
  return (
    <svg viewBox="0 0 120 90" width="120" height="90" className="mx-auto mb-2" aria-hidden="true">
      <ellipse cx="60" cy="80" rx="44" ry="6" fill="#3C3C3C" opacity=".08" />
      <rect x="34" y="38" width="52" height="40" rx="6" fill="#F3F1EA" stroke="#D5D3CB" strokeWidth="2" />
      <rect x="44" y="30" width="52" height="40" rx="6" fill="#fff" stroke="#D4D1C7" strokeWidth="2" />
      <path d="M60 62v-12" stroke="#36963B" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 52c-8-1-12-6-12-11 8 0 12 4 12 11zM60 54c6-1 10-5 10-10-7 0-10 4-10 10z" fill="#48B84E" />
    </svg>
  );
}

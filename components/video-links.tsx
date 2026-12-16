import { shortUrl, type PageLink } from '@/lib/page-links';

// The video links of one page. They open in a new tab; nothing about the video is fetched.
export function VideoLinks({ links }: { links: PageLink[] }) {
  const videos = links.filter(l => l.video);
  if (videos.length === 0) return null;
  return (
    <ul className="mb-2.5 flex flex-col gap-2" aria-label="Video links on this page">
      {videos.map(l => (
        <li key={l.url} className="vrow">
          <span className="chip">Video</span>
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate" title={l.url}>
            <b>{l.host}</b> <span className="sub">{shortUrl(l.url)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

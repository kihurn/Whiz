import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO_HOSTS, cleanLink, extractUrls, isVideoHost, pageLinks, readLinks, shortUrl } from '../lib/page-links.ts';

test('video hosts, subdomains included, lookalikes not', () => {
  for (const u of ['https://www.youtube.com/watch?v=x', 'https://youtu.be/x', 'https://m.youtube.com/x', 'https://vimeo.com/1', 'https://player.vimeo.com/video/1', 'https://www.dailymotion.com/video/x', 'https://loom.com/share/x', 'http://x.panopto.eu/y']) {
    assert.equal(cleanLink(u)?.video, true, u);
  }
  for (const u of ['https://notyoutube.com/x', 'https://youtube.com.evil.example/x', 'https://example.com/youtube.com', 'https://github.com/a/b']) assert.equal(cleanLink(u)?.video, false, u);
  assert.ok(VIDEO_HOSTS.includes('youtu.be') && isVideoHost('vimeo.com'));
});

test('only http and https are kept', () => {
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/a.pdf', 'mailto:a@b.co', 'ftp://a.b/c', 'not a url', '', 5, null, 'https://localhost/x', 'https://' + 'a'.repeat(2100) + '.com']) assert.equal(cleanLink(u), null, String(u));
  assert.deepEqual(cleanLink('HTTPS://WWW.YouTube.com/watch?v=1'), { url: 'https://www.youtube.com/watch?v=1', host: 'youtube.com', video: true });
});

test('urls in text lose trailing punctuation; links merge and dedupe', () => {
  assert.deepEqual(extractUrls('See (https://youtu.be/ab). And https://vimeo.com/9, ok'), ['https://youtu.be/ab', 'https://vimeo.com/9']);
  const l = pageLinks(['https://youtu.be/ab', 'javascript:x'], 'again https://youtu.be/ab and https://example.com/a');
  assert.deepEqual(l.map(x => x.host), ['youtu.be', 'example.com']);
  assert.equal(pageLinks(Array.from({ length: 40 }, (_, i) => `https://a.com/${i}`), '').length, 20);
  assert.deepEqual(pageLinks('nope', ''), []);
});

test('stored links are re-checked; urls shown short', () => {
  assert.deepEqual(readLinks([{ url: 'https://youtu.be/a', video: false }, { url: 'javascript:1' }, null]), [{ url: 'https://youtu.be/a', host: 'youtu.be', video: true }]);
  assert.deepEqual(readLinks('x'), []);
  assert.equal(shortUrl('https://www.youtube.com/watch?v=abcdefghijklmnopqrstuvwxyz0123456789'), 'youtube.com/watch?v=abcdefghijklmnopqrstuvwxyz0…');
  assert.equal(shortUrl('https://youtu.be/ab/'), 'youtu.be/ab');
});

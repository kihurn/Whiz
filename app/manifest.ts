import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Whiz',
    short_name: 'Whiz',
    description: 'A study app built as a study path',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF9F5',
    theme_color: '#FAF9F5',
    icons: [
      { src: '/mascot/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/mascot/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}

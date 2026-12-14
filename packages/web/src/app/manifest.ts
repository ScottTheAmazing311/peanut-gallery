import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Peanut Gallery',
    short_name: 'Peanut Gallery',
    description: 'Synced movie commentary, watch parties, and floating pop-up bubbles.',
    start_url: '/party',
    display: 'standalone',
    background_color: '#0b0b0d',
    theme_color: '#0b0b0d',
    orientation: 'any',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}

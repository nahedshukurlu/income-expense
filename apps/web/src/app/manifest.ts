import type { MetadataRoute } from 'next';
import { az } from '@/lib/i18n/az';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: az.app.fullName,
    short_name: az.app.name,
    description: az.app.description,
    lang: 'az',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#047857',
    categories: ['finance', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

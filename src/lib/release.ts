import type { ReleaseType } from '../types';

export function formatReleaseLabel(type?: ReleaseType): string {
  switch (type) {
    case 'album':
      return 'Studio Album';
    case 'ep':
      return 'EP';
    case 'single':
      return 'Single';
    case 'compilation':
      return 'Compilation';
    case 'live':
      return 'Live Album';
    case 'remix':
      return 'Remix Album';
    case 'soundtrack':
      return 'Soundtrack';
    case 'feature':
      return 'Featured Appearance';
    case 'other':
      return 'Release';
    default:
      return 'Album';
  }
}

export function formatReleaseLabelShort(type?: ReleaseType): string {
  switch (type) {
    case 'album':
      return 'Album';
    case 'ep':
      return 'EP';
    case 'single':
      return 'Single';
    case 'compilation':
      return 'Compilation';
    case 'live':
      return 'Live';
    case 'remix':
      return 'Remix';
    case 'soundtrack':
      return 'Soundtrack';
    case 'feature':
      return 'Feature';
    case 'other':
      return 'Release';
    default:
      return 'Album';
  }
}

export function formatEditionMeta(editionCount?: number): string {
  if (!editionCount || editionCount <= 1) return '';
  return `${editionCount} editions`;
}

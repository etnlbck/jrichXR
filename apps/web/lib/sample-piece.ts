import { assetWebPath, type GalleryExperience } from '@jrichforms/experience';
import { getSeedExperience } from '@/lib/config';
import { DEFAULT_EXPERIENCE_ID } from '@/lib/experience-id';

export type SamplePiecePart = 'model' | 'marker' | 'narration';

const PART_LABEL: Record<SamplePiecePart, string> = {
  model: 'model',
  marker: 'marker',
  narration: 'narration',
};

const seed = getSeedExperience();

/** Untitled No. 7 files still attached to some other piece. */
export function samplePieceParts(experience: GalleryExperience): SamplePiecePart[] {
  if (experience.id === DEFAULT_EXPERIENCE_ID) return [];
  const parts: SamplePiecePart[] = [];
  const finished = assetWebPath(experience, 'finished-glb');
  const seedFinished = assetWebPath(seed, 'finished-glb');
  if (finished && seedFinished && finished === seedFinished) parts.push('model');

  if (
    experience.marker.web.imageTargetName === seed.marker.web.imageTargetName &&
    experience.marker.web.imageTargetJson === seed.marker.web.imageTargetJson
  ) {
    parts.push('marker');
  }

  const narration = assetWebPath(experience, 'narration');
  const seedNarration = assetWebPath(seed, 'narration');
  if (narration && seedNarration && narration === seedNarration) {
    parts.push('narration');
  }
  return parts;
}

export function samplePieceList(parts: SamplePiecePart[]): string {
  const labels = parts.map((part) => PART_LABEL[part]);
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

export function samplePieceMessage(parts: SamplePiecePart[]): string | null {
  if (parts.length === 0) return null;
  return `Still using the Untitled No. 7 sample ${samplePieceList(parts)}. Visitors will see that sculpture until you replace it.`;
}

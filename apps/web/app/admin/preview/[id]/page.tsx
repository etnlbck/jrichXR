import Link from 'next/link';
import { notFound } from 'next/navigation';
import ArExperience from '@/components/ArExperience';
import { requireArtist } from '@/lib/artist-access';
import { getArtistBrand } from '@/lib/brand-store';
import { buildAppConfig } from '@/lib/config';
import { parseExperienceId } from '@/lib/experience-id';
import {
  canEditExperience,
  getExperienceAccess,
  pendingBrand,
  seedDraftIfMissing,
} from '@/lib/experience-store';
import { samplePieceParts } from '@/lib/sample-piece';
import styles from './preview.module.css';

export const dynamic = 'force-dynamic';

export default async function AdminPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = parseExperienceId((await params).id);
  if (!id) notFound();
  const artist = await requireArtist();
  if (!(await canEditExperience(id, artist))) notFound();

  let draft;
  try {
    draft = await seedDraftIfMissing(id);
  } catch {
    notFound();
  }

  const access = await getExperienceAccess(id);
  const brand = pendingBrand(
    draft.experience,
    access ? await getArtistBrand(access.ownerUserId) : {}
  );
  const sample = samplePieceParts(draft.experience).length > 0;

  return (
    <>
      <div className={styles.bar}>
        <p>
          {sample
            ? 'This is still the Untitled No. 7 sample. Visitors see it on a phone after you publish.'
            : 'Draft preview. Visitors see this on a phone after you publish.'}
        </p>
        <Link href={`/admin/${id}`}>Back to editor</Link>
      </div>
      <ArExperience
        appConfig={buildAppConfig({ ...draft.experience, brand })}
        stage
      />
    </>
  );
}

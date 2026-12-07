import AdminEditor from '@/components/AdminEditor';
import { requireArtist } from '@/lib/artist-access';
import { DEFAULT_EXPERIENCE_ID, parseExperienceId } from '@/lib/experience-id';
import { parseEditorTab } from '@/lib/editor-tabs';
import {
  canEditExperience,
  isBlobConfigured,
  seedDraftIfMissing,
  status,
} from '@/lib/experience-store';
import { PIN_ID_RE } from '@/lib/pins';
import { notFound } from 'next/navigation';

export default async function AdminExperiencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; pin?: string | string[] }>;
}) {
  const { id: raw } = await params;
  const id = parseExperienceId(raw);
  if (!id) notFound();
  const artist = await requireArtist();
  if (!(await canEditExperience(id, artist))) notFound();

  const st = await status(id);
  const warning =
    id === DEFAULT_EXPERIENCE_ID && !isBlobConfigured()
      ? 'BLOB_READ_WRITE_TOKEN unset — showing seed; saves require Blob'
      : null;
  const draft = await seedDraftIfMissing(id).catch(() => null);
  if (!draft) notFound();

  const { tab, pin } = await searchParams;
  const pinId = Array.isArray(pin) ? pin[0] : pin;
  return (
    <AdminEditor
      key={id}
      experienceId={id}
      initialTab={parseEditorTab(tab)}
      initialPinId={pinId && PIN_ID_RE.test(pinId) ? pinId : null}
      initialData={{
        experience: draft.experience,
        revision: draft.revision,
        status: st,
        warning,
      }}
    />
  );
}

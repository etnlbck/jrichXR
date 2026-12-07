import AdminList from '@/components/AdminList';
import { requireArtist } from '@/lib/artist-access';
import { listExperiences } from '@/lib/experience-store';

export default async function AdminPage() {
  const artist = await requireArtist();
  const listed = await listExperiences(artist);
  return (
    <AdminList
      initialData={{
        experiences: listed.experiences,
        blobConfigured: listed.blobConfigured,
        isAdmin: artist.isAdmin,
      }}
    />
  );
}

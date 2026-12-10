import { getCurrentUser } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { normaliseLead } from '@/lib/leads';
import MediaPage from '@/components/editor/pages/MediaPage';

// Whether this person may correct any picture's name and alt text: the owner,
// or a lead of the subject who reviews (the API checks again on every write).
async function curates(user) {
  if (!user?.id) return false;
  if (user.role === 'admin') return true;
  try {
    await connectDB();
    const c = await Contributor.findById(user.id).select('lead subject').lean();
    const lead = normaliseLead(c?.lead, c?.subject);
    return !!(lead?.active && lead.canReview);
  } catch {
    return false;
  }
}

export default async function MediaRoute() {
  const contributor = await getCurrentUser();
  return <MediaPage subjectId={contributor?.subject} contributor={contributor} canCurate={await curates(contributor)} />;
}

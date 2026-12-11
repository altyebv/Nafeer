import { getCurrentUser } from '@/lib/auth';
import { readCommunity } from '@/lib/community';
import JourneyPage from '@/components/together/JourneyPage';

// «المسيرة» — every team's progress, moments and leads' lines
// (docs/together.md C1). One snapshot document read; rebuilt after the
// response when it is older than an hour (lib/community.js).
export const dynamic = 'force-dynamic';

export default async function TogetherRoute() {
  const user = await getCurrentUser();
  const community = await readCommunity().catch((e) => { console.warn('[together]', e.message); return null; });
  return <JourneyPage community={community} subjectId={user?.subject || null} />;
}

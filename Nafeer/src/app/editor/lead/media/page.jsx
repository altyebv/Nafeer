import { getCurrentUser } from '@/lib/auth';
import LeadMediaPage from '@/components/editor/pages/LeadMediaPage';

// Upload requests for the lead's subject (UI pass U6). Who may see it is
// decided by /api/media/requests?view=queue on every load; anyone else gets
// its refusal on the page. The owner reviews the editor's subject.
export default async function LeadMediaRoute() {
  const user = await getCurrentUser();
  return <LeadMediaPage subjectId={user?.subject || null} isAdmin={user?.role === 'admin'} />;
}

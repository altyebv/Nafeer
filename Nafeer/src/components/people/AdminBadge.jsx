import { Badge } from '@/components/ui';

// ─── «الإدارة» beside an admin's name (decided 2026-12-19) ────────────────────
// The founder signs as «المؤسس», which says who they are. Any other admin
// signs with their own name (lib/adminAuth.js adminLabel), so this badge, in
// its own colour, tells members and leads that the name is an admin's.
// `role` is the stored author role: 'admin' for an admin's words.
export const SELF_EXPLAINING = new Set(['المؤسس', 'الإدارة', 'نفير']);

export default function AdminBadge({ name, role }) {
  if (role !== 'admin' || !name || SELF_EXPLAINING.has(name)) return null;
  return <Badge size="sm" tone="special" dot={false}>الإدارة</Badge>;
}

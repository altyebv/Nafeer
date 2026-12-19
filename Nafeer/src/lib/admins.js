import { Admin } from '@/lib/models/Admin';

// ─── Which admin is the founder (decided 2026-12-19) ──────────────────────────
// The founder signs as «المؤسس»; any other admin by their own name, with a
// «الإدارة» badge where a name is shown (lib/adminAuth.js adminLabel). An
// admin marked `founder` is the founder; with none marked, the first admin
// created. One read, at sign-in only: the answer rides in the admin's token.
export async function isFounder(admin) {
  if (!admin?._id) return false;
  if (admin.founder === true) return true;
  const marked = await Admin.exists({ founder: true });
  if (marked) return false;
  const earlier = await Admin.exists({ _id: { $ne: admin._id }, createdAt: { $lt: admin.createdAt } });
  return !earlier;
}

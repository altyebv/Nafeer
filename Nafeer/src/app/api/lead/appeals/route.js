import { after } from 'next/server';
import { requireContributor, ok, err } from '@/lib/api/guard';
import { AppealError, resolveAppeal } from '@/lib/appeals';
import { recordAudit } from '@/lib/audit';

// ─── POST /api/lead/appeals (co-lead first, decided 2026-12-19) ───────────────
// Body: { id, outcome: 'upheld'|'dismissed', resolution? }
// The subject's other lead decides an appeal that went to them
// (lib/appeals.js deciderOf). The list rides on GET /api/lead/team.
export async function POST(request) {
  try {
    const user = await requireContributor();
    if (user.role === 'admin' || !user.lead?.active) return err('للقادة فقط', 403);
    const body = await request.json().catch(() => ({}));
    if (typeof body.id !== 'string' || !/^[a-f\d]{24}$/i.test(body.id)) return err('المعرّف غير صالح');
    const by = { id: String(user.id), name: user.name || 'القائد الآخر', kind: 'lead' };
    const appeal = await resolveAppeal(body.id, { outcome: body.outcome, resolution: body.resolution, by });
    after(() => recordAudit(by, {
      action: 'appeal.resolve', subjectId: appeal.subjectId,
      target: { kind: appeal.kind, id: appeal.targetId, label: appeal.targetLabel },
      meta: { outcome: appeal.status, by: appeal.byName, against: appeal.againstName },
    }));
    return ok({ id: String(appeal._id), status: appeal.status });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof AppealError) return err(e.message, e.status);
    console.error('[POST /api/lead/appeals]', e);
    return err('خطأ في الخادم', 500);
  }
}

import { requireLeadOfOwnSubject, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import { cleanInvite, inviteContributor, InviteError } from '@/lib/invite';
import { recordAudit } from '@/lib/audit';
import { SKILL_LABEL } from '@/shared/skills';

// ─── POST /api/lead/invite (docs/together.md C4) ──────────────────────────────
// A lead with `canManageTeam` invites a specialist: someone with a skill and
// no subject, who works from the board for every team. Their own subject's
// members still come through recruiting. Audited, so the owner sees who
// brought whom.
export async function POST(request) {
  try {
    const { user, subjectId } = await requireLeadOfOwnSubject('canManageTeam');
    if (user.role === 'admin') return err('ادعُ من لوحة الإدارة', 403);
    const body = await readBody(request, 8_000);
    const invite = cleanInvite(body, { allowSubject: false });
    const { contributor, email } = await inviteContributor({ ...invite, invitedBy: user.name || '' });
    await recordAudit({ id: user.id, name: user.name, kind: 'lead' }, {
      action: 'specialist.invite', subjectId,
      target: { kind: 'contributor', id: contributor._id, label: invite.name },
      meta: { skills: invite.skills.map((s) => SKILL_LABEL[s]) },
    });
    return ok({ id: String(contributor._id), email: { ok: email.ok } });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof InviteError) return err(e.message, e.status);
    console.error('[POST /api/lead/invite]', e);
    return err('خطأ في الخادم', 500);
  }
}

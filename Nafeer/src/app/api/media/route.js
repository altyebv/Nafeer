import { NextResponse } from 'next/server';
import { connectDB }       from '@/lib/db';
import { Media }           from '@/lib/models/Media';
import { Lesson }          from '@/lib/models/Lesson';
import { getCurrentUser }  from '@/lib/auth';
import { getAdminAsUser }  from '@/lib/adminAuth';
import { requireContributor } from '@/lib/api/guard';
import { Need } from '@/lib/models/Need';
import { storeImage, UploadError } from '@/lib/mediaUpload';
import { mediaUsage }      from '@/lib/mediaUsage';
import { SUBJECT_IDS }     from '@/shared/curriculum';

async function getUser() {
  return (await getCurrentUser()) ?? (await getAdminAsUser());
}

const fail = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });

// A request waiting for a lead holds a file in storage; this caps what one
// contributor can park there (free-tier storage, docs on cost).
const MAX_OPEN_REQUESTS = 10;

// Only what is in the library: requests waiting or rejected stay out of the
// library and the picker. Records from before requests have no status.
const IN_LIBRARY = { status: { $nin: ['pending', 'rejected'] } };

// ─── GET /api/media ───────────────────────────────────────────────────────────
// ?usage=1 adds `usage` — the lessons that show each picture (the media page
// asks; the picker does not).

export async function GET(request) {
  const user = await getUser();
  if (!user) return fail('غير مصرح', 401);

  const { searchParams } = new URL(request.url);
  const isAdmin = user.role === 'admin';

  await connectDB();

  const filter = { ...IN_LIBRARY };
  if (isAdmin) {
    const subjectParam = searchParams.get('subjectId');
    if (subjectParam && (SUBJECT_IDS.includes(subjectParam) || subjectParam === 'common')) {
      filter.subjectId = subjectParam;
    }
  } else {
    filter.subjectId = { $in: [user.subject, 'common'] };
  }

  const media = await Media.find(filter).sort({ createdAt: -1 }).lean();
  let usage = null;
  if (searchParams.get('usage') === '1') {
    const subjects = isAdmin ? [...new Set(media.map((m) => m.subjectId))] : [user.subject];
    usage = await mediaUsage(subjects.filter(Boolean));
  }
  const data = media.map(({ _id, ...m }) => ({
    id: _id.toString(), ...m, ...(usage && { usage: usage[m.contentId] || [] }),
  }));

  return NextResponse.json({ ok: true, data });
}

// ─── POST /api/media ──────────────────────────────────────────────────────────
// multipart/form-data. The owner uploads straight into the library (file,
// subjectId, alt). A contributor's upload is a request (UI pass U6): it goes to
// their own subject as `pending` with a name, alt text (required), the lesson
// it is for and a word for the lead, until a lead accepts or rejects it.

export async function POST(request) {
  let user;
  try {
    user = await requireContributor({ write: true });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
  const isAdmin = user.role === 'admin';

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return fail('بيانات الطلب غير صالحة');
  }

  const text = (key, max) => String(formData.get(key) || '').trim().slice(0, max);
  const alt = text('alt', 500);
  const title = text('title', 120);

  let subjectId;
  let request_ = null;
  if (isAdmin) {
    subjectId = formData.get('subjectId');
    if (!subjectId || (!SUBJECT_IDS.includes(subjectId) && subjectId !== 'common')) {
      return fail('معرّف المادة غير صالح');
    }
  } else {
    if (!alt) return fail('النص البديل مطلوب: يقرؤه قارئ الشاشة للطالب');
    await connectDB();
    // An illustrator's upload for an image need they took on the board
    // (docs/together.md C4): it goes to that need's subject and lesson, which
    // may not be theirs.
    const needId = text('needId', 40);
    const need = needId && /^[a-f0-9]{24}$/i.test(needId)
      ? await Need.findOne({ _id: needId, kind: 'image', status: 'taken', takenBy: user.id }).select('subjectId lessonId').lean()
      : null;
    if (needId && !need) return fail('لم تأخذ طلب الصورة هذا', 403);
    subjectId = need ? need.subjectId : user.subject;
    if (!subjectId) return fail('لا مادة لحسابك', 403);

    const open = await Media.countDocuments({ uploadedBy: user.id, status: 'pending' });
    if (open >= MAX_OPEN_REQUESTS) {
      return fail(`لديك ${open} طلبات بانتظار القائد. انتظر ردّه قبل طلبات جديدة.`, 429);
    }

    const lessonContentId = need ? need.lessonId : text('lessonContentId', 80) || null;
    if (lessonContentId && !(await Lesson.exists({ contentId: lessonContentId, subjectId }))) {
      return fail('الدرس ليس من مادتك');
    }
    request_ = { status: 'pending', lessonContentId, note: text('note', 500), submittedAt: new Date() };
  }

  let stored;
  try {
    stored = await storeImage(formData.get('file'), subjectId);
  } catch (e) {
    if (e instanceof UploadError) return fail(e.message, e.status);
    throw e;
  }

  await connectDB();
  const media = await Media.create({
    ...stored,
    subjectId,
    alt,
    title,
    uploadedBy: user.id,
    ...(request_ || { status: 'approved' }),
  });

  const { _id, ...rest } = media.toObject();
  return NextResponse.json({ ok: true, data: { id: _id.toString(), ...rest } }, { status: 201 });
}

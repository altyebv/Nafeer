import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import { randomBytes } from 'node:crypto';
import { APP_ENV, BASE, DB_NAME, MONGO_URI, PASSWORD } from './env.mjs';

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const oid = (v) => new mongoose.Types.ObjectId(v);
export const col = (name) => mongoose.connection.db.collection(name);
export const connect = () => mongoose.connect(MONGO_URI, { dbName: DB_NAME });
export const disconnect = () => mongoose.disconnect();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Results ───────────────────────────────────────────────────────────────────
export const results = { checks: 0, failures: [], observations: [], timings: {} };
export function check(suite, id, severity, title, pass, detail) {
  results.checks++;
  if (!pass) results.failures.push({ suite, id, severity, title, detail });
}
export const observe = (suite, id, title, data) => results.observations.push({ suite, id, title, data });

// ── HTTP ──────────────────────────────────────────────────────────────────────
const secret = new TextEncoder().encode(APP_ENV.JWT_SECRET);
const sign = (payload) => new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1d').sign(secret);

let ip = 0;
export function client(cookies = {}, meta = {}) {
  const jar = { ...cookies };
  const call = async (method, url, body, headers = {}) => {
    const started = performance.now();
    const isForm = body instanceof FormData;
    ip++;
    const res = await fetch(BASE + url, {
      method,
      redirect: 'manual',
      headers: {
        cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
        'x-real-ip': `10.0.${(ip >> 8) & 255}.${ip & 255}`, // keeps rate limits out of the way
        ...(body !== undefined && !isForm && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : isForm || typeof body === 'string' ? body : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      jar[pair.slice(0, i)] = pair.slice(i + 1);
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    const ms = performance.now() - started;
    const key = `${method} ${url.split('?')[0].replace(/\/([A-Z]+_[\w-]+|[a-f\d]{24})(?=\/|$)/g, '/:id')}`;
    (results.timings[key] ||= []).push(ms);
    return { status: res.status, body: json, text, ms };
  };
  return {
    ...meta, jar,
    get: (u, h) => call('GET', u, undefined, h),
    post: (u, b, h) => call('POST', u, b, h),
    put: (u, b) => call('PUT', u, b),
    patch: (u, b) => call('PATCH', u, b),
    del: (u, b) => call('DELETE', u, b),
  };
}

export async function sessionFor(c) {
  return client({
    nafeer_token: await sign({
      id: String(c._id), sessionVersion: c.sessionVersion ?? 0, email: c.email, username: c.username,
      name: c.name, subject: c.subject, role: 'contributor',
    }),
  }, { id: String(c._id), name: c.name, email: c.email, username: c.username, subject: c.subject });
}

export async function adminSession() {
  const a = await col('admins').findOne({});
  return client({
    nafeer_admin: await sign({ role: 'admin', id: String(a._id), username: a.username, displayName: a.displayName || a.username, email: a.email }),
  }, { id: String(a._id), name: 'admin' });
}

// ── Fixtures, written straight to the database ────────────────────────────────
let seq = 0;
export const uid = (p = 'STR') => `${p}_${Date.now().toString(36)}_${(seq++).toString(36)}_${randomBytes(2).toString('hex')}`;
const passwordHash = bcrypt.hashSync(PASSWORD, 6);

export const ALL_PERMS = { canReview: true, canManageTeam: true, canDecideApplicants: true, canEditInterview: true, canIntervene: true, canPublish: true };

export async function makeContributor({ subject = 'GEOGRAPHY', status = 'approved', lead = null, paused = false, name, extra = {} } = {}) {
  const key = `s${randomBytes(4).toString('hex')}`;
  const doc = {
    name: name || `اختبار ${key}`, email: `${key}@example.com`, username: key, passwordHash,
    subject, status, role: 'contributor', onboarded: status === 'approved', sessionVersion: 0,
    subjectsOfInterest: subject ? [subject] : [],
    lead: lead ? {
      active: true, subject, canReview: true, canManageTeam: true, canDecideApplicants: false,
      canEditInterview: false, canIntervene: false, canPublish: false, ...lead, since: new Date(), awayUntil: null,
    } : { active: false },
    paused: paused
      ? { active: true, until: new Date(Date.now() + 7 * DAY), reason: 'سبب تجريبي للإيقاف', byId: '', byName: 'قائد', at: new Date() }
      : { active: false },
    stats: { lastActiveAt: new Date() }, createdAt: new Date(), updatedAt: new Date(), ...extra,
  };
  const { insertedId } = await col('contributors').insertOne(doc);
  return { ...doc, _id: insertedId };
}
export const person = async (opts) => sessionFor(await makeContributor(opts));

export async function unitOf(subject) {
  const u = await col('units').findOne({ subjectId: subject });
  if (!u) throw new Error(`no unit for ${subject}`);
  return u.contentId;
}

export async function makeLesson(owner, { subject = 'GEOGRAPHY', status = 'draft', title, extra = {} } = {}) {
  const lessonId = uid(`${subject}_STR`);
  const sectionId = `${lessonId}_S1`;
  const blockId = `${sectionId}_B1`;
  const by = oid(owner.id);
  const base = { subjectId: subject, createdBy: by, version: 1, status, createdAt: new Date(), updatedAt: new Date(), changelog: [] };
  await col('lessons').insertOne({
    ...base, contentId: lessonId, unitContentId: await unitOf(subject), title: title || `درس ${lessonId}`,
    order: 900, estimatedMinutes: 10, summary: 'ملخص', ownerId: by, notes: [], notesCount: 0, credits: [], intervention: null,
    reviewState: { returned: false, round: 0, submittedAt: status === 'review' ? new Date() : null }, ...extra,
  });
  await col('sections').insertOne({ ...base, contentId: sectionId, lessonContentId: lessonId, title: 'قسم', order: 1, learningType: 'UNDERSTANDING', kind: 'GENERAL', conceptIds: [], partIndex: 0 });
  await col('blocks').insertOne({ ...base, contentId: blockId, sectionContentId: sectionId, type: 'TEXT', content: 'نص تجريبي', order: 1 });
  return { lessonId, sectionId, blockId };
}
export const lessonDoc = (lessonId) => col('lessons').findOne({ contentId: lessonId });

// What a reviewer sends with an approval: the stamp of the lesson as read.
export const stampOf = async (lessonId) => {
  const d = await lessonDoc(lessonId);
  return `${d.version || 1}.${d.contentRev || 0}`;
};

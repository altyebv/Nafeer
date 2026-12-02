/**
 * emailService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Single entry point for all email sending in the CMS.
 *
 * Usage:
 *   import { sendEmail } from '@/lib/email/emailService';
 *
 *   const result = await sendEmail({
 *     to:       'user@example.com',
 *     subject:  'Optional override',        // overrides template subject
 *     template: 'magic_link',
 *     data:     { name: 'Ahmed', link: 'https://...' },
 *     replyTo:  'someone@example.com',      // optional — defaults to EMAIL_REPLY_TO
 *   });
 *
 * Returns:
 *   { ok: true,  id: '<resend-message-id>' }
 *   { ok: false, error: '<message>' }
 *
 * Future-proofing:
 *   - Swap provider: replace the `_sendViaResend` function below.
 *   - Automation: import `sendEmail` directly in any server-side trigger.
 *   - Batch: wrap multiple `sendEmail` calls in a queue/job system.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { renderTemplate, TEMPLATE_KEYS } from './templates/index';
import { logEmail }                       from './EmailLogger';
import { EmailLog }                       from '@/lib/models/EmailLog';

const RESEND_API_URL = 'https://api.resend.com/emails';

// Sender identity — override via env
const DEFAULT_FROM     = process.env.EMAIL_FROM     || 'نفير <zool@nafeer4sudan.site>';
const DEFAULT_REPLY_TO = process.env.EMAIL_REPLY_TO || 'zool@nafeer4sudan.site';

// ─── Types (JSDoc) ────────────────────────────────────────────────────────────

/**
 * @typedef {'magic_link' | 'onboarding_invite' | 'beta_invite' | 'custom_message' | 'interview_invite' | 'application_received' | 'application_rejected' | 'talent_pool_invite' | 'interview_reminder' | 'password_reset'} EmailTemplateType
 */

/**
 * @typedef {Object} SendEmailOptions
 * @property {string}            to
 * @property {EmailTemplateType} template
 * @property {Record<string,any>} data
 * @property {string}            [subject]   - overrides the template default
 * @property {string}            [replyTo]
 * @property {string}            [from]
 * @property {Date}              [scheduledAt] - Resend sends it then (up to 30 days ahead); cancel or move it with cancelScheduledEmail / rescheduleEmail
 */

/**
 * @typedef {Object} SendEmailResult
 * @property {boolean} ok
 * @property {string}  [id]
 * @property {string}  [error]
 */

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Send an email using a named template.
 *
 * @param {SendEmailOptions} options
 * @returns {Promise<SendEmailResult>}
 */
export async function sendEmail({ to, template, data = {}, subject, replyTo, from, scheduledAt }) {
  // ── 1. Validate ────────────────────────────────────────────────────────────
  if (!to)       return { ok: false, error: 'Recipient email is required.' };
  if (!template) return { ok: false, error: 'Template name is required.'   };

  if (!TEMPLATE_KEYS.includes(template)) {
    return { ok: false, error: `Unknown template: "${template}". Valid: ${TEMPLATE_KEYS.join(', ')}` };
  }

  // ── 2. Render ──────────────────────────────────────────────────────────────
  let rendered;
  try {
    rendered = renderTemplate(template, data);
  } catch (err) {
    return { ok: false, error: `Template render error: ${err.message}` };
  }

  const finalSubject = subject || rendered.subject;
  const finalFrom    = from    || DEFAULT_FROM;
  const finalReplyTo = replyTo || DEFAULT_REPLY_TO;

  // On the dev database (docs/dev-database.md) nothing is sent: the people
  // there are test personas. The email is rendered — so template errors still
  // show — and printed instead.
  if (process.env.MONGODB_DB?.endsWith('_dev')) {
    const when = scheduledAt ? ` (scheduled for ${new Date(scheduledAt).toISOString()})` : '';
    console.info(`\n✉️  [dev, not sent${when}] to ${to} — ${finalSubject}\n${rendered.text}\n`);
    return { ok: true, id: DEV_ID };
  }

  // ── 3. Send ────────────────────────────────────────────────────────────────
  let result;
  try {
    result = await _sendViaResend({
      to,
      from:    finalFrom,
      replyTo: finalReplyTo,
      subject: finalSubject,
      html:    rendered.html,
      text:    rendered.text,
      scheduledAt,
    });
  } catch (err) {
    const error = `Provider error: ${err.message}`;
    await logEmail({ to, subject: finalSubject, template, status: 'failed', error });
    return { ok: false, error };
  }

  // ── 4. Log ─────────────────────────────────────────────────────────────────
  await logEmail({
    to,
    subject:  finalSubject,
    template,
    status:   result.ok ? 'sent' : 'failed',
    error:    result.ok ? undefined : result.error,
    providerId: result.id,
    scheduledFor: scheduledAt ? new Date(scheduledAt) : undefined,
  });

  return result;
}

// ─── Provider: Resend ─────────────────────────────────────────────────────────
// Replace this function to swap providers (Postmark, SendGrid, SES, etc.).

/**
 * @param {{ to: string; from: string; replyTo?: string; subject: string; html: string; text: string }} payload
 * @returns {Promise<SendEmailResult>}
 */
async function _sendViaResend({ to, from, replyTo, subject, html, text, scheduledAt }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY environment variable is not set.');
  }

  const body = { from, to, subject, html, text };
  if (replyTo) body.reply_to = replyTo;
  if (scheduledAt) body.scheduled_at = new Date(scheduledAt).toISOString();

  const response = await fetch(RESEND_API_URL, {
    method:  'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(body),
  });

  const json = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = json?.message || json?.error || `HTTP ${response.status}`;
    return { ok: false, error: `Resend: ${message}` };
  }

  return { ok: true, id: json.id };
}
// ─── Scheduled emails ─────────────────────────────────────────────────────────
// A send made with `scheduledAt` waits at Resend until then; these move or
// cancel it. Neither throws: a failure is returned. On the dev database there
// is nothing at Resend, so they only print.

const DEV_ID = 'dev-not-sent';

/** The provider id worth keeping — null for a dev send or a failed one. */
export const providerIdOf = (result) => (result?.ok && result.id && result.id !== DEV_ID ? result.id : null);

async function _resendCall(path, method, body) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY environment variable is not set.' };
  try {
    const response = await fetch(`${RESEND_API_URL}/${path}`, {
      method,
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.ok) return { ok: true };
    const json = await response.json().catch(() => ({}));
    return { ok: false, error: `Resend: ${json?.message || json?.error || `HTTP ${response.status}`}` };
  } catch (err) {
    return { ok: false, error: `Provider error: ${err.message}` };
  }
}

/** Cancels a scheduled email; its log row is marked canceled. */
export async function cancelScheduledEmail(id) {
  if (!id) return { ok: true };
  if (process.env.MONGODB_DB?.endsWith('_dev')) { console.info(`✉️  [dev] cancel scheduled ${id}`); return { ok: true }; }
  const result = await _resendCall(`${id}/cancel`, 'POST');
  if (result.ok) {
    await EmailLog.updateOne({ providerId: id }, { $set: { delivery: 'canceled', deliveryUpdatedAt: new Date() } }).catch(() => {});
  }
  return result;
}

/** Moves a scheduled email to a new time. */
export async function rescheduleEmail(id, at) {
  if (!id) return { ok: true };
  if (process.env.MONGODB_DB?.endsWith('_dev')) { console.info(`✉️  [dev] reschedule ${id} → ${new Date(at).toISOString()}`); return { ok: true }; }
  const result = await _resendCall(id, 'PATCH', { scheduled_at: new Date(at).toISOString() });
  if (result.ok) await EmailLog.updateOne({ providerId: id }, { $set: { scheduledFor: new Date(at) } }).catch(() => {});
  return result;
}

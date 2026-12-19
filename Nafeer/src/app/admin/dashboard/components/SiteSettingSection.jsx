'use client';
import { useState, useEffect } from 'react';
import { Eye, HandHeart } from 'lucide-react';
import { SectionHeader } from './ui/shared';
import { formatNumber } from '@/lib/format';
import { Button, Field, Input } from '@/components/ui';

// ── Toggle switch ─────────────────────────────────────────────────────────────
function Toggle({ checked, onChange, loading }) {
  return (
    <button
      onClick={() => !loading && onChange(!checked)}
      className="relative shrink-0 transition-all duration-300"
      style={{
        width: 44, height: 24,
        borderRadius: 12,
        background: checked ? 'var(--accent, #d4891e)' : 'rgba(255,255,255,0.08)',
        border: `1px solid ${checked ? 'rgba(212,137,30,0.5)' : 'rgba(255,255,255,0.12)'}`,
        cursor: loading ? 'wait' : 'pointer',
        opacity: loading ? 0.6 : 1,
      }}
      aria-checked={checked}
      role="switch"
    >
      <span
        className="absolute top-0.5 transition-all duration-300"
        style={{
          width: 18, height: 18, borderRadius: '50%',
          background: checked ? '#0e0c09' : 'rgba(255,255,255,0.35)',
          right: checked ? 3 : 'auto',
          left:  checked ? 'auto' : 3,
          top: 2,
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        }}
      />
    </button>
  );
}

// ── Setting row ───────────────────────────────────────────────────────────────
function SettingRow({ label, description, checked, onChange, loading }) {
  return (
    <div
      className="flex items-center justify-between gap-6 px-5 py-4 rounded-xl transition-all duration-200"
      style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.06)',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.04)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.02)')}
    >
      <div>
        <p className="text-sm font-arabic text-ink-100 font-medium">{label}</p>
        {description && (
          <p className="text-xs text-ink-500 mt-0.5 leading-relaxed">{description}</p>
        )}
      </div>
      <Toggle checked={checked} onChange={onChange} loading={loading} />
    </div>
  );
}

// ── «نفير HQ»: the contributors' WhatsApp group (lib/hq.js) ───────────────────
// Kept in the database, not the code: the repository is public.
function HqLinkRow({ value, onSaved, showToast }) {
  const [link, setLink] = useState(value || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setLink(value || ''); }, [value]);
  const save = async () => {
    setBusy(true); setError('');
    const res = await fetch('/api/admin/site-setting', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hqWhatsapp: link }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data.ok) { onSaved(data.data.hqWhatsapp || ''); showToast(link.trim() ? 'تم الحفظ ✓' : 'أُزيل الرابط'); }
    else setError(data.error || 'لم يُحفظ');
  };
  // Role tokens and the shared controls (docs/design-system.md), so the design
  // lint's ratchet stays where it was.
  return (
    <div className="px-5 py-4 rounded-card border border-line bg-raised flex flex-col gap-3">
      <Field label="مجموعة «نفير HQ» على واتساب" error={error || undefined}
        hint="للتعريف والاستقبال. يراه كل مساهم معتمد في لوحته، والجدد بارزاً في أسبوعيهم الأولين. لا يظهر للعامة ولا في الصفحة الرئيسية.">
        <Input type="url" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)}
          placeholder="https://chat.whatsapp.com/…" />
      </Field>
      <div className="flex justify-end">
        <Button variant="primary" size="sm" onClick={save} loading={busy} disabled={link.trim() === (value || '')}>
          احفظ
        </Button>
      </div>
    </div>
  );
}

// ── Main section ──────────────────────────────────────────────────────────────
export function SiteSettingsSection() {
  const [settings, setSettings] = useState({ showContributorsOnLanding: true, showFriendsOnLanding: false });
  const [stats,    setStats]    = useState({ visitCount: null, supportCount: null });
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(null); // key being saved
  const [toast,    setToast]    = useState(null);

  useEffect(() => {
    fetch('/api/admin/site-setting')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setSettings(d.data);
          setStats({
            visitCount:   d.data.visitCount   ?? 0,
            supportCount: d.data.supportCount ?? 0,
          });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const update = async (key, value) => {
    setSaving(key);
    const prev = settings[key];
    setSettings((s) => ({ ...s, [key]: value })); // optimistic

    const res  = await fetch('/api/admin/site-setting', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value }),
    });
    const data = await res.json();

    setSaving(null);
    if (data.ok) {
      showToast('تم الحفظ ✓');
    } else {
      setSettings((s) => ({ ...s, [key]: prev })); // revert
      showToast('حدث خطأ — لم يُحفظ');
    }
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  return (
    <div>
      <SectionHeader
        title="إعدادات الموقع"
        description="تحكم في ما يظهر وما يُخفى في الصفحة الرئيسية"
      />

      <div className="px-4 sm:px-6 lg:px-8 pb-8 max-w-2xl">
        {loading ? (
          <div className="flex items-center gap-3 text-ink-500 text-sm py-8">
            <span className="animate-spin inline-block w-4 h-4 border-2 border-ink-700 border-t-sand-400 rounded-full" />
            جارٍ التحميل…
          </div>
        ) : (
          <div className="space-y-6">

            {/* ── Analytics stats ── */}
            <div>
              <p className="text-sm font-arabic font-semibold text-ink-400 mb-3">
                الإحصائيات
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { label: 'زيارات الصفحة', value: stats.visitCount, icon: Eye },
                  { label: 'طلاب داعمون', value: stats.supportCount, icon: HandHeart },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="flex items-center gap-4 px-5 py-4 rounded-xl"
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <stat.icon size={22} strokeWidth={1.75} className="text-ink-500 shrink-0" aria-hidden="true" />
                    <div>
                      <p
                        className="text-2xl font-bold font-mono tabular-nums"
                        style={{ color: 'var(--accent, #d4891e)' }}
                      >
                        {stat.value === null ? '…' : formatNumber(stat.value)}
                      </p>
                      <p className="text-xs text-ink-500 font-arabic mt-0.5">{stat.label}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Contributors' community ── */}
            <div>
              <p className="t-label font-semibold text-fg-muted mb-3">مجتمع المساهمين</p>
              <HqLinkRow value={settings.hqWhatsapp} showToast={showToast}
                onSaved={(v) => setSettings((s) => ({ ...s, hqWhatsapp: v }))} />
            </div>

            {/* ── The editor ── */}
            <div>
              <p className="t-label font-semibold text-fg-muted mb-3">المحرر</p>
              <SettingRow
                label="دليل التأليف"
                description="عند التفعيل، يرى المساهمون في المحرر سطر «ليه؟» تحت الحقل الذي يكتبون فيه، وأين سيظهر كل سؤال في بشير."
                checked={!!settings.authoringGuide}
                onChange={(v) => update('authoringGuide', v)}
                loading={saving === 'authoringGuide'}
              />
            </div>

            {/* ── Landing page toggles ── */}
            <div>
              <p className="text-sm font-arabic font-semibold text-ink-400 mb-3">
                الصفحة الرئيسية
              </p>

              <div className="space-y-3">
              <SettingRow
                label="قسم المساهمين (قاعة الشرف)"
                description="عند التفعيل، يظهر قسم أعمدة المشروع في الصفحة الرئيسية مع بيانات المساهمين المعتمدين."
                checked={settings.showContributorsOnLanding}
                onChange={(v) => update('showContributorsOnLanding', v)}
                loading={saving === 'showContributorsOnLanding'}
              />
              <SettingRow
                label="قسم أصدقاء بشير"
                description="عند التفعيل، تظهر في الصفحة الرئيسية أسماء من لم يُقبلوا واختاروا الانضمام لأصدقاء بشير ووافقوا على ظهور أسمائهم."
                checked={!!settings.showFriendsOnLanding}
                onChange={(v) => update('showFriendsOnLanding', v)}
                loading={saving === 'showFriendsOnLanding'}
              />
              </div>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div
            className="fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-3 rounded-xl text-sm font-mono shadow-2xl z-50 transition-all"
            style={{
              background: 'rgba(20,18,14,0.95)',
              border: '1px solid rgba(212,137,30,0.3)',
              color: 'var(--accent, #d4891e)',
              backdropFilter: 'blur(16px)',
            }}
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
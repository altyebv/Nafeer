import mongoose from 'mongoose';

// ── Daily visit bucket ─────────────────────────────────────────────────────────
const DailyVisitSchema = new mongoose.Schema(
  {
    date:  { type: String, required: true }, // 'YYYY-MM-DD'
    count: { type: Number, default: 0 },
  },
  { _id: false }
);

// ── Main schema ────────────────────────────────────────────────────────────────
const SiteSettingsSchema = new mongoose.Schema(
  {
    // Singleton key — always 'global'
    key: { type: String, default: 'global', unique: true },

    // Landing page toggles
    showContributorsOnLanding: { type: Boolean, default: true },
    // «أصدقاء بشير» — rejected applicants who opted in (Contributor.friendSince).
    // Off until the owner turns it on.
    showFriendsOnLanding:      { type: Boolean, default: false },

    // «نفير HQ»: the contributors' WhatsApp invite link (lib/hq.js). Shown
    // only to signed-in contributors; never returned by the public route.
    hqWhatsapp: { type: String, default: '', trim: true },

    // The authoring guide in the editor (docs/authoring-guide.md): «ليه؟»
    // lines, where a question will appear, readiness on Basheer's levels.
    // Off until the founder turns it on; contributors get it with the
    // editor layout's own read of this document.
    authoringGuide: { type: Boolean, default: false },

    // Analytics — cumulative
    visitCount:   { type: Number, default: 0 },
    supportCount: { type: Number, default: 0 },

    // Analytics — daily buckets (last 90 days kept)
    visitsByDay: { type: [DailyVisitSchema], default: [] },
  },
  { timestamps: true }
);

// Helper to get (or create) the single settings document
SiteSettingsSchema.statics.getGlobal = async function () {
  let settings = await this.findOne({ key: 'global' });
  if (!settings) settings = await this.create({ key: 'global' });
  return settings;
};

export const SiteSettings =
  mongoose.models.SiteSettings ||
  mongoose.model('SiteSettings', SiteSettingsSchema);
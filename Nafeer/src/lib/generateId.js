// ─── generateId ───────────────────────────────────────────────────────────────
// Random content id for items with no positional id: `${prefix}_${ms}_${6 chars}`,
// e.g. `q_1765328400000_k3x9ab`. Safe on server and client. Units and lessons
// use numbered ids instead (lib/curriculumIds.js).
export function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

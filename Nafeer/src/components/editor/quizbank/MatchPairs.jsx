'use client';

export default function MatchPairs({ pairs, onChange }) {
  const rows = pairs.length ? pairs : [{ right: '', left: '' }, { right: '', left: '' }];

  const updatePair = (index, side, value) => {
    const next = [...rows];
    next[index] = { ...next[index], [side]: value };
    onChange(next);
  };

  const addPair = () => onChange([...rows, { right: '', left: '' }]);
  const removePair = (index) => onChange(rows.filter((_, idx) => idx !== index));

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_auto_1fr_auto] gap-2 px-2 t-caption text-fg-subtle">
        <span>العمود الأيمن</span>
        <span />
        <span>العمود الأيسر</span>
        <span />
      </div>
      {rows.map((pair, index) => (
        <div key={index} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 rounded-control border border-line bg-sunken p-2">
          <input
            type="text"
            value={pair.right}
            onChange={(e) => updatePair(index, 'right', e.target.value)}
            className="min-w-0 h-10 rounded-control border border-line-strong bg-page px-3 t-ui text-fg outline-none placeholder:text-fg-subtle focus:border-line-accent focus:ring-1 focus:ring-line-accent"
            placeholder={`أ${index + 1}`}
          />
          <span className="text-fg-subtle" aria-hidden="true">↔</span>
          <input
            type="text"
            value={pair.left}
            onChange={(e) => updatePair(index, 'left', e.target.value)}
            className="min-w-0 h-10 rounded-control border border-line-strong bg-page px-3 t-ui text-fg outline-none placeholder:text-fg-subtle focus:border-line-accent focus:ring-1 focus:ring-line-accent"
            placeholder={`ب${index + 1}`}
          />
          <button
            type="button"
            onClick={() => removePair(index)}
            className="rounded-control p-2 text-fg-subtle transition-colors hover:bg-danger-surface hover:text-danger"
            title="حذف الزوج"
            aria-label="حذف الزوج"
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addPair}
        className="rounded-control border border-dashed border-line-strong px-3 py-2 t-label text-fg-muted transition-colors hover:border-line-accent hover:text-fg-accent"
      >
        + أضف زوجاً
      </button>
    </div>
  );
}

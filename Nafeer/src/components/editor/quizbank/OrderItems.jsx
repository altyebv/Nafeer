'use client';

export default function OrderItems({ items, onChange }) {
  const rows = items.length ? items : ['', '', ''];

  const updateItem = (index, value) => {
    const next = [...rows];
    next[index] = value;
    onChange(next);
  };

  const addItem = () => onChange([...rows, '']);
  const removeItem = (index) => onChange(rows.filter((_, idx) => idx !== index));

  return (
    <div className="space-y-2">
      <p className="t-caption text-fg-subtle">اكتب العناصر بالترتيب الصحيح. سيظهر ترتيبها مختلطاً للطالب.</p>
      {rows.map((item, index) => (
        <div key={index} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-control border border-line bg-sunken p-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-control border border-line bg-raised t-label text-fg-muted tabular-nums">
            {index + 1}
          </span>
          <input
            type="text"
            value={item}
            onChange={(e) => updateItem(index, e.target.value)}
            className="min-w-0 h-10 rounded-control border border-line-strong bg-page px-3 t-ui text-fg outline-none placeholder:text-fg-subtle focus:border-line-accent focus:ring-1 focus:ring-line-accent"
            placeholder={`العنصر ${index + 1}`}
          />
          <button
            type="button"
            onClick={() => removeItem(index)}
            className="rounded-control p-2 text-fg-subtle transition-colors hover:bg-danger-surface hover:text-danger"
            title="حذف العنصر"
            aria-label="حذف العنصر"
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addItem}
        className="rounded-control border border-dashed border-line-strong px-3 py-2 t-label text-fg-muted transition-colors hover:border-line-accent hover:text-fg-accent"
      >
        + أضف عنصراً
      </button>
    </div>
  );
}

import { describe, it, expect } from 'vitest';
import { FORMATS, JOIN, columnLayout, fileName, fitSize, initials, joinCardText } from '@/lib/shareCard/content';

describe('share card content', () => {
  it('spaces two initials so Arabic letters do not join', () => {
    expect(initials('سارة أحمد محمد')).toBe('س أ');
    expect(initials('  زين ')).toBe('ز');
    expect(initials('سارة القائدة')).toBe('س ق');
    expect(initials('آل')).toBe('آ');
    expect(initials('')).toBe('م');
  });

  it('keeps the joining text fixed and gender-neutral', () => {
    const t = joinCardText({ name: ' سارة أحمد ', subjectName: 'الفيزياء' });
    expect(t.headline).toBe(JOIN.headline);
    expect(t.lines).toEqual(JOIN.lines);
    expect(t.name).toBe('سارة أحمد');
    expect(t.meta).toBe('الفيزياء');
    expect(joinCardText({ name: '' }).name).toBe('مساهم');
    expect(joinCardText({ name: 'x' }).meta).toBe('');
  });

  it('centres the column inside each format', () => {
    for (const f of Object.values(FORMATS)) {
      const { total, top } = columnLayout(f);
      expect(top).toBeGreaterThan(0);
      expect(top + total).toBeLessThan(f.height);
      expect(Math.abs(top - (f.height - top - total))).toBeLessThanOrEqual(1);
    }
    const s = FORMATS.story;
    expect(columnLayout(s, { hasMeta: false }).total).toBeLessThan(columnLayout(s).total);
  });

  it('shrinks a long name to fit, but not below the floor', () => {
    const measure = (size) => size * 20;          // 20 glyphs wide
    expect(fitSize(measure, 25, 400)).toBe(20);
    expect(fitSize(measure, 25, 10)).toBe(15);    // floor: 60% of 25
    expect(fitSize(measure, 25, 1000)).toBe(25);
  });

  it('names the file safely', () => {
    expect(fileName('sara_a', 'story')).toBe('basheer-sara_a-story.png');
    expect(fileName('a/b c', 'wide')).toBe('basheer-a-b-c-wide.png');
    expect(fileName('ݣلال', 'story')).toBe('basheer-ݣلال-story.png');
  });
});

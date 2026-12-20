import { describe, it, expect } from 'vitest';
import {
  POOL_MOOD_IDS, POOL_NAMES, POOLS, checkEntry, checkPool, emptyEntry, entryFromFallback, newEntryId,
  parsePoolsDoc, placeholdersIn, serializePools, validatePools,
} from '@/shared/stringPools';

const pool = (name) => POOLS.find((p) => p.name === name);
const NEW_ID = /^[a-z0-9]{8}$/;

describe('parsePoolsDoc', () => {
  it('fills every known pool and keeps unknown pools apart', () => {
    const { pools, unknown } = parsePoolsDoc({
      pools: {
        greetings_morning: { strings: [{ id: 'g1', text: 'صباح الخير', weight: 2, tags: ['morning'] }] },
        legacy_pool: { strings: [{ text: 'x' }] },
      },
    });
    expect(Object.keys(pools)).toEqual(POOL_NAMES);
    expect(pools.greetings_morning).toEqual([{
      id: 'g1', title: '', title_male: '', title_female: '', mood: '',
      text: 'صباح الخير', text_male: '', text_female: '', weight: 2, tags: ['morning'],
    }]);
    expect(pools.exam_crunch).toEqual([]);
    expect(unknown).toEqual({ legacy_pool: { strings: [{ text: 'x' }] } });
  });

  it('handles a missing doc', () => {
    const { pools, unknown } = parsePoolsDoc(null);
    expect(pools.cta_idle_prompt).toEqual([]);
    expect(unknown).toEqual({});
  });

  it('keeps IDs, and gives a new one to an entry without one or repeating one', () => {
    const { pools } = parsePoolsDoc({
      pools: { notif_daily: { strings: [
        { id: 'app_daily_1', text: 'a', title: 'ع' },
        { id: 'app_daily_1', text: 'b' },
        { text: 'c' },
        { id: 'not an id', text: 'd' },
      ] } },
    });
    const ids = pools.notif_daily.map((e) => e.id);
    expect(ids[0]).toBe('app_daily_1');
    expect(ids.slice(1).every((id) => NEW_ID.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(4);
    expect(pools.notif_daily[0].title).toBe('ع');
  });
});

describe('entry IDs', () => {
  it('makes short URL-safe IDs that avoid the taken ones', () => {
    expect(newEntryId()).toMatch(NEW_ID);
    expect(emptyEntry().id).toMatch(NEW_ID);
    const taken = new Set(Array.from({ length: 50 }, () => newEntryId()));
    expect(taken.has(newEntryId(taken))).toBe(false);
  });

  it('copies a fallback line with its app_ ID, the first form as the general one', () => {
    const f = pool('notif_streak_risk').fallback.find((x) => x.id === 'app_risk_2');
    expect(entryFromFallback(f)).toMatchObject({
      id: 'app_risk_2', title: 'إلحق! ⏰', title_male: '', title_female: 'إلحقي! ⏰',
      text: f.text, text_male: '', text_female: f.text_female, weight: 1, tags: [],
    });
  });
});

describe('checkEntry', () => {
  const ok = { id: 'abc12345', text: 'ابدأ', text_male: '', text_female: 'ابدئي', weight: 1, tags: [] };

  it('passes a well-formed entry', () => {
    expect(checkEntry(ok)).toEqual({ errors: [], warnings: [] });
  });

  it('blocks what the app would drop', () => {
    expect(checkEntry({ ...ok, text: '  ' }).errors).toHaveLength(1);
    expect(checkEntry({ ...ok, weight: 0 }).errors).toHaveLength(1);
    expect(checkEntry({ ...ok, weight: '' }).errors).toHaveLength(1);
    expect(checkEntry({ ...ok, tags: ['night'] }).errors).toHaveLength(1);
  });

  it('warns on placeholders no call site supplies, in any form', () => {
    expect(checkEntry({ ...ok, text_female: 'اليوم {streak} 🔥' }).warnings).toHaveLength(1);
    expect(placeholdersIn('{a} و {b} و {a}')).toEqual(['a', 'b']);
  });

  it('accepts the placeholders a remark pool is always given, there only', () => {
    expect(checkEntry({ ...ok, text: '{streak} يوم! كدا الشطارة.' }, pool('remark_streak_milestone')).warnings).toEqual([]);
    expect(checkEntry({ ...ok, text: '{days} من {count}' }, pool('remark_month')).warnings).toEqual([]);
    expect(checkEntry({ ...ok, text: '{days}. ماشي صاح.' }, pool('remark_streak_milestone')).warnings).toHaveLength(1);
    expect(checkEntry({ ...ok, text: '{streak} يوم' }, pool('remark_plan_done')).warnings).toHaveLength(1);
    expect(checkEntry({ ...ok, text: '{streak} يوم' }, pool('greetings_morning')).warnings).toHaveLength(1);
  });

  it('lists the four remark pools with their fallbacks', () => {
    const names = ['remark_streak_milestone', 'remark_plan_done', 'remark_month', 'remark_month_empty'];
    for (const n of names) {
      const p = pool(n);
      expect(p.notification).toBeFalsy();
      expect(p.fallback.length).toBeGreaterThan(0);
      for (const f of p.fallback) expect(checkEntry({ ...ok, text: f.text, text_female: '' }, p).warnings).toEqual([]);
    }
    const { pools } = parsePoolsDoc({ pools: { remark_plan_done: { strings: [{ id: 'r1', text: 'تمام', title: 'x' }] } } });
    expect(serializePools(pools).remark_plan_done.strings).toEqual([{ id: 'r1', text: 'تمام', weight: 1, tags: [] }]);
  });

  it('in a notification pool, warns only on placeholders that pool cannot fill, titles included', () => {
    const p = pool('notif_streak_risk');
    expect(checkEntry({ ...ok, title: '{streak} يا {name}', text: 'يلا' }, p).warnings).toEqual([]);
    const r = checkEntry({ ...ok, title: 'فاضل {days_left}', text_male: '{lesson}' }, p);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('{days_left}، {lesson}');
  });
});

describe('checkPool', () => {
  const line = (id, text = 'يلا') => ({ ...emptyEntry(), id, text });

  it('blocks repeated IDs in any pool', () => {
    expect(checkPool([line('a'), line('a')], pool('exam_crunch')).errors).toHaveLength(1);
    expect(checkPool([line('a'), line('b')], pool('exam_crunch')).errors).toEqual([]);
  });

  it('warns when a notification pool has under 4 lines, but not when it is empty', () => {
    const p = pool('notif_daily');
    expect(checkPool([], p).warnings).toEqual([]);
    expect(checkPool([line('a'), line('b'), line('c')], p).warnings).toHaveLength(1);
    expect(checkPool(['a', 'b', 'c', 'd'].map((id) => line(id)), p).warnings).toEqual([]);
    expect(checkPool([line('a'), line('b')], pool('exam_crunch')).warnings).toEqual([]);
  });

  it('warns when every line needs a placeholder that may be missing', () => {
    const p = pool('notif_daily');
    const named = ['a', 'b', 'c', 'd'].map((id) => line(id, 'يا {name}'));
    expect(checkPool(named, p).warnings).toHaveLength(1);
    expect(checkPool([...named, line('e')], p).warnings).toEqual([]);
    // The next-lesson pool is only sent when a lesson is known.
    const lessons = ['a', 'b', 'c', 'd'].map((id) => line(id, '{lesson} في {subject}'));
    expect(checkPool(lessons, pool('notif_next_lesson')).warnings).toEqual([]);
  });

  it('marks the placeholders the contract says are always there', () => {
    const always = Object.fromEntries(POOLS.filter((p) => p.notification)
      .map((p) => [p.name, p.placeholders.filter((x) => x.always).map((x) => x.id)]));
    expect(always).toEqual({
      notif_daily: [], notif_next_lesson: ['lesson', 'subject'],
      notif_review: ['subject'], notif_practice: ['subject'], notif_streak_risk: ['streak'],
      notif_streak_last_call: ['streak'],
      notif_away_short: ['days_away'], notif_away_long: ['days_away'], notif_last_call: [],
      notif_exam_countdown: ['days_left'],
    });
    const streaky = ['a', 'b', 'c', 'd'].map((id) => line(id, '{streak} يا {name}'));
    expect(checkPool(streaky, pool('notif_streak_risk')).warnings).toHaveLength(1);
    expect(checkPool([...streaky, line('e', '{streak} بس')], pool('notif_streak_risk')).warnings).toEqual([]);
  });

  it('accepts every pool filled with the app\'s own lines, bar the short-pool warning', () => {
    for (const p of POOLS.filter((x) => x.notification)) {
      const entries = p.fallback.map(entryFromFallback);
      expect(entries.every((e) => checkEntry(e, p).warnings.length === 0)).toBe(true);
      const r = checkPool(entries, p);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toHaveLength(entries.length < 4 ? 1 : 0);
    }
  });
});

describe('mood', () => {
  it('gives every notification pool a known default face, and no other pool one', () => {
    for (const p of POOLS) {
      if (p.notification) expect(POOL_MOOD_IDS).toContain(p.defaultMood);
      else expect(p.defaultMood).toBeUndefined();
    }
    expect(pool('notif_streak_last_call').defaultMood).toBe('panic');
  });

  it('round-trips a chosen face, and writes none when blank or outside notification pools', () => {
    const { pools } = parsePoolsDoc({ pools: {
      notif_daily: { strings: [{ id: 'a', text: 'يلا', mood: 'party' }, { id: 'b', text: 'هسع', mood: '  ' }] },
      greetings_morning: { strings: [{ id: 'c', text: 'صباح', mood: 'cool' }] },
    } });
    expect(pools.notif_daily.map((e) => e.mood)).toEqual(['party', '']);
    const out = serializePools(pools);
    expect(out.notif_daily.strings[0].mood).toBe('party');
    expect('mood' in out.notif_daily.strings[1]).toBe(false);
    expect('mood' in out.greetings_morning.strings[0]).toBe(false);
    expect(serializePools(parsePoolsDoc({ pools: out }).pools)).toEqual(out);
  });

  it('warns, without blocking, on a face the app does not know', () => {
    const e = { ...emptyEntry(), text: 'يلا', mood: 'grin' };
    const r = checkEntry(e, pool('notif_daily'));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(1);
    expect(checkEntry({ ...e, mood: 'flex' }, pool('notif_daily')).warnings).toEqual([]);
    expect(checkEntry({ ...e, mood: '' }, pool('notif_daily')).warnings).toEqual([]);
  });
});

describe('serializePools', () => {
  it('writes the shape the app reads, dropping blank gendered forms', () => {
    const { pools } = parsePoolsDoc({});
    pools.cta_idle_prompt = [{ id: 'c1', text: ' لم تبدأ بعد؟ ', text_male: ' ', text_female: 'لم تبدئي بعد؟', weight: 1.5, tags: ['at_risk'], title: 'ignored' }];
    const out = serializePools(pools, { legacy_pool: { strings: [] } });
    expect(out.cta_idle_prompt).toEqual({
      strings: [{ id: 'c1', text: 'لم تبدأ بعد؟', text_female: 'لم تبدئي بعد؟', weight: 1.5, tags: ['at_risk'] }],
    });
    expect(out.greetings_evening).toEqual({ strings: [] });
    expect(out.legacy_pool).toEqual({ strings: [] });
  });

  it('writes titles in notification pools, dropping blank ones', () => {
    const { pools } = parsePoolsDoc({});
    pools.notif_daily = [{ ...emptyEntry(), id: 'n1', title: ' يا {name} ', title_female: '', title_male: 'يا زول', text: 'يلا' }];
    expect(serializePools(pools).notif_daily.strings).toEqual([
      { id: 'n1', text: 'يلا', weight: 1, tags: [], title: 'يا {name}', title_male: 'يا زول' },
    ]);
  });

  it('round-trips through parse unchanged', () => {
    const { pools } = parsePoolsDoc({});
    pools.notif_away_long = pool('notif_away_long').fallback.map(entryFromFallback);
    const once = serializePools(pools);
    expect(serializePools(parsePoolsDoc({ pools: once }).pools)).toEqual(once);
  });

  it('counts errors across pools', () => {
    const { pools } = parsePoolsDoc({});
    pools.exam_crunch = [{ ...emptyEntry(), text: '', weight: -1 }];
    const r = validatePools(pools);
    expect(r.errors).toBe(2);
    expect(Object.keys(r.byEntry)).toEqual(['exam_crunch:0']);
    expect(r.byPool).toEqual({});
  });
});

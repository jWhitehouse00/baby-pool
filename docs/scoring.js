// Points per question. Change the numbers here if you want different odds.
(function (root) {
  const DAY = 86400000;
  const num = v => (v === '' || v == null ? null : Number(v));
  const ounces = g => (num(g.lb) == null ? null : num(g.lb) * 16 + (num(g.oz) || 0));
  const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const closeness = (max, lost) => Math.max(0, Math.round(max - lost));

  const RULES = [
    { key: 'date', label: 'Date', max: 30, rule: '3 off per day away',
      has: a => !!a.date, score: (g, a) => closeness(30, 3 * Math.abs(Date.parse(g.date) - Date.parse(a.date)) / DAY) },
    { key: 'weight', label: 'Weight', max: 20, rule: '1 off per ounce away',
      has: a => ounces(a) != null, score: (g, a) => ounces(g) == null ? 0 : closeness(20, Math.abs(ounces(g) - ounces(a))) },
    { key: 'time', label: 'Time', max: 10, rule: '1 off per half hour away, around the clock',
      has: a => !!a.time, score: (g, a) => {
        if (!g.time) return 0;
        const d = Math.abs(minutes(g.time) - minutes(a.time));
        return closeness(10, Math.min(d, 1440 - d) / 30);
      } },
    { key: 'length', label: 'Length', max: 10, rule: '1 off per quarter inch away',
      has: a => num(a.length) != null, score: (g, a) => num(g.length) == null ? 0 : closeness(10, Math.abs(num(g.length) - num(a.length)) * 4) },
    { key: 'sex', label: 'Girl or boy', max: 10, rule: 'Right or nothing', has: a => !!a.sex, score: (g, a) => g.sex === a.sex ? 10 : 0 },
    { key: 'hair', label: 'Hair', max: 10, rule: 'Right or nothing', has: a => !!a.hair, score: (g, a) => g.hair === a.hair ? 10 : 0 },
    { key: 'hairColor', label: 'Hair color', max: 5, rule: 'Skipped if baby is bald',
      has: a => !!a.hairColor && a.hair !== 'Basically bald', score: (g, a) => g.hairColor === a.hairColor ? 5 : 0 },
    { key: 'eyes', label: 'Eyes', max: 5, rule: 'Right or nothing', has: a => !!a.eyes, score: (g, a) => g.eyes === a.eyes ? 5 : 0 },
  ];

  const hiddenBy = key => (key === 'hairColor' ? 'hair' : key);
  const activeRules = hidden => RULES.filter(r => !hidden.includes(hiddenBy(r.key)));

  // Highest score first. Equal scores share a rank.
  function leaderboard(guesses, actual, hidden) {
    const rules = activeRules(hidden).filter(r => r.has(actual));
    const rows = guesses.map(g => {
      const parts = rules.map(r => ({ label: r.label, max: r.max, points: r.score(g, actual) }));
      return { guess: g, parts, total: parts.reduce((s, p) => s + p.points, 0) };
    }).sort((x, y) => y.total - x.total);
    rows.forEach((r, i) => { r.rank = i && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1; });
    return rows;
  }

  root.BabyScoring = { activeRules, leaderboard, ounces };
})(typeof window === 'undefined' ? globalThis : window);

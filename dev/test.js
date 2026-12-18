// node --test dev/test.js
const test = require('node:test'), assert = require('node:assert');
const fake = require('./fake-google');
require('../docs/scoring.js');
const bet = (o = {}) => ({ editKey: 'a'.repeat(32), name: 'Ann', date: '2027-03-14', time: '14:30', lb: 7, oz: 8, length: '20.25',
  sex: 'Girl', hair: 'Not bald', hairColor: 'Black', eyes: 'Blue', message: 'hi', ...o });
const post = (g, b) => JSON.parse(g.post(JSON.stringify(b)));

test('saves a bet and never exposes the edit key', () => {
  const g = fake(), r = post(g, bet());
  assert.ok(r.ok, r.error);
  assert.equal(r.guesses[0].time, '14:30');
  assert.ok(!g.get().includes('a'.repeat(32)));
});
test('same key edits, new key adds, duplicate name refused', () => {
  const g = fake();
  post(g, bet());
  assert.equal(post(g, bet({ lb: 9 })).guesses.length, 1);
  assert.match(post(g, bet({ editKey: 'b'.repeat(32), name: ' ann ' })).error, /already bet/);
  assert.equal(post(g, bet({ editKey: 'b'.repeat(32), name: 'Bo' })).guesses.length, 2);
});
test('other bets stay hidden until you have bet or betting closes', () => {
  const g = fake();
  post(g, bet());
  const stranger = JSON.parse(g.get());
  assert.equal(stranger.guessesHidden, true); assert.equal(stranger.guesses.length, 0); assert.equal(stranger.count, 1);
  assert.equal(JSON.parse(g.get('zzz,' + 'a'.repeat(32))).guesses.length, 1);
  assert.equal(post(g, bet({ editKey: 'b'.repeat(32), name: 'Bo' })).guesses.length, 2);
  g.set('Results', 'Date', '3/14/2027');
  assert.equal(JSON.parse(g.get()).guesses.length, 2);
});
test('old hair answers read as the new ones', () => {
  const g = fake();
  post(g, bet());
  g.sheets.Guesses.d[1][8] = 'Full head';
  assert.equal(JSON.parse(g.get('a'.repeat(32))).guesses[0].hair, 'Not bald');
});
test('formula-like text is stored as text', () => {
  const r = post(fake(), bet({ name: '=IMPORTXML("x")', message: '+1' }));
  assert.equal(r.guesses[0].name, '=IMPORTXML("x")');
});
test('rejects bad input', () => {
  for (const o of [{ name: ' ' }, { date: '2027-02-30' }, { date: null }, { time: '25:00' }, { lb: 99 }, { hair: 'Wig' }, { hairColor: '' }, { editKey: 'x' }])
    assert.equal(post(fake(), bet(o)).ok, false, JSON.stringify(o));
  assert.equal(JSON.parse(fake().post('nope')).ok, false);
  assert.equal(JSON.parse(fake().post('null')).ok, false);
});
test('hidden questions are not required', () => {
  const g = fake();
  g.set('Settings', 'Hide questions', 'Sex, eyes');
  assert.ok(post(g, bet({ sex: '', eyes: '' })).ok);
});
test('closes on the close date or once the baby is born', () => {
  const g = fake();
  g.set('Settings', 'Bets close', '1/1/2020');
  assert.match(post(g, bet()).error, /closed/);
  const h = fake();
  h.set('Results', 'Date', '3/14/27'); h.set('Results', 'Time', '12:05 am');
  const s = JSON.parse(h.get());
  assert.equal(s.open, false); assert.equal(s.results.date, '2027-03-14'); assert.equal(s.results.time, '00:05');
});
test('scoring', () => {
  const { leaderboard } = globalThis.BabyScoring;
  const actual = { date: '2027-03-14', time: '00:10', lb: '7', oz: '8', length: '20.25', sex: 'Girl', hair: 'Not bald', hairColor: 'Black', eyes: 'Blue' };
  const rows = leaderboard([bet({ time: '23:40', date: '2027-03-12', lb: 6, oz: 15 }), bet({ time: '00:10' })], actual, []);
  assert.equal(rows[0].total, 100);
  assert.equal(rows[1].total, 100 - 6 - 1 - 9);
  assert.equal(leaderboard([bet()], { date: '2027-03-14' }, [])[0].total, 30);
});

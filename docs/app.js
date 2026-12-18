(() => {
  const $ = id => document.getElementById(id);
  const API = window.BABY_POOL_API || (['localhost', '127.0.0.1'].includes(location.hostname) ? '/api' : '');
  const STORE = 'baby-pool-slips'; // { guessId: editKey } for bets placed on this device
  let state = null;
  let editKey = null;   // key for the bet currently in the form
  let formOpen = false; // user asked to edit, or to add another bet

  // ---------- helpers ----------
  function el(tag, cls, ...kids) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids.filter(k => k != null && k !== ''));
    return n;
  }
  function loadMine() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }
  function remember(id, key) {
    mine[id] = key;
    try { localStorage.setItem(STORE, JSON.stringify(mine)); } catch { /* private window: editing just won't survive a reload */ }
  }
  const mine = loadMine();
  function newKey() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  }
  // Dates are plain calendar days, so always format in UTC.
  const fmtDate = (iso, opts) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
  const longDate = iso => fmtDate(iso, { weekday: 'long', month: 'long', day: 'numeric' });
  const shortDate = iso => fmtDate(iso, { month: 'short', day: 'numeric' });
  function fmtTime(t) {
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  const fmtWeight = oz => `${Math.floor(oz / 16)} lb ${oz % 16} oz`;
  const initials = name => name.split(/\s+/).map(w => Array.from(w)[0]).slice(0, 2).join('').toUpperCase();
  const shown = q => !state.settings.hidden.includes(q);
  function describe(g) {
    const oz = BabyScoring.ounces(g);
    const hair = !g.hair ? '' : g.hair === 'Basically bald' ? 'basically bald' : g.hairColor ? `${g.hairColor.toLowerCase()} hair` : 'not bald';
    const bits = [
      shown('time') && g.time && fmtTime(g.time),
      shown('weight') && oz != null && fmtWeight(oz),
      shown('length') && g.length && `${g.length} in`,
      shown('sex') && g.sex && g.sex.toLowerCase(),
      shown('hair') && hair,
      shown('eyes') && g.eyes && `${g.eyes.toLowerCase()} eyes`,
    ].filter(Boolean);
    return bits.join(', ');
  }

  // ---------- network ----------
  async function call(body) {
    // A plain string body keeps this a "simple" request, which Apps Script requires.
    // Sending this device's keys lets the script show everyone's bets once you've placed one.
    const keys = Object.values(mine).slice(0, 20).join(',');
    const url = body || !keys ? API : API + (API.includes('?') ? '&' : '?') + 'keys=' + encodeURIComponent(keys);
    const res = await fetch(url, body ? { method: 'POST', body: JSON.stringify(body) } : { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) { const e = new Error(data.error); e.friendly = true; throw e; }
    return data;
  }
  function notice(text, retry) {
    $('notice').hidden = !text;
    $('notice').replaceChildren(text || '');
    if (retry) {
      const b = el('button', '', 'Try again');
      b.onclick = load;
      $('notice').append(b);
    }
  }
  async function load() {
    notice('');
    if (!API) {
      $('subhead').textContent = '';
      return notice('Almost there: add your Apps Script URL to config.js.');
    }
    try {
      state = await call();
      render();
    } catch (e) {
      $('subhead').textContent = '';
      notice(e.friendly ? e.message : 'Could not load the bets.', true);
    }
  }

  // ---------- form ----------
  document.querySelectorAll('[data-choice]').forEach(box => {
    for (const opt of box.dataset.options.split(',')) {
      const input = el('input');
      input.type = 'radio'; input.name = box.dataset.choice; input.value = opt;
      box.append(el('label', '', input, el('span', '', opt)));
    }
  });
  const form = $('form');
  const picked = name => form.querySelector(`input[name="${name}"]:checked`)?.value || '';

  function syncForm() {
    $('weightOut').textContent = fmtWeight(+$('weight').value);
    $('weight').setAttribute('aria-valuetext', $('weightOut').textContent);
    $('lengthOut').textContent = `${+$('length').value} in`;
    $('length').setAttribute('aria-valuetext', `${+$('length').value} inches`);
    $('hairColorField').hidden = !shown('hair') || !picked('hair') || picked('hair') === 'Basically bald';
    const due = state.settings.dueDate, d = $('date').value;
    let hint = due ? `Due ${longDate(due)}` : '';
    if (due && d) {
      const off = Math.round((Date.parse(d) - Date.parse(due)) / 86400000);
      hint = off ? `${Math.abs(off)} day${Math.abs(off) === 1 ? '' : 's'} ${off < 0 ? 'early' : 'late'}` : 'Right on the due date';
    }
    $('dateHint').textContent = hint;
  }
  form.addEventListener('input', syncForm);

  function openForm(guess) {
    form.reset();
    $('formError').textContent = '';
    editKey = guess ? mine[guess.id] : newKey();
    if (guess) {
      for (const k of ['name', 'date', 'time', 'message']) $(k).value = guess[k];
      if (BabyScoring.ounces(guess) != null) $('weight').value = BabyScoring.ounces(guess);
      if (guess.length) $('length').value = guess.length;
      for (const k of ['sex', 'hair', 'hairColor', 'eyes']) {
        const r = [...form.querySelectorAll(`input[name="${k}"]`)].find(i => i.value === guess[k]);
        if (r) r.checked = true;
      }
    }
    $('betTitle').textContent = guess ? 'Change your bet' : 'Place your bet';
    $('submit').textContent = guess ? 'Save changes' : 'Place bet';
    syncForm();
  }

  function firstProblem() {
    const checks = [
      ['name', !$('name').value.trim(), 'Add your name.'],
      ['date', !$('date').value, 'Pick a birth date.'],
      ['time', shown('time') && !$('time').value, 'Pick a time of day.'],
      ['sex', shown('sex') && !picked('sex'), 'Pick girl or boy.'],
      ['hair', shown('hair') && !picked('hair'), 'Pick how much hair.'],
      ['hairColor', shown('hair') && picked('hair') && picked('hair') !== 'Basically bald' && !picked('hairColor'), 'Pick a hair color.'],
      ['eyes', shown('eyes') && !picked('eyes'), 'Pick an eye color.'],
    ];
    return checks.find(c => c[1]);
  }

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const bad = firstProblem();
    $('formError').textContent = bad ? bad[2] : '';
    if (bad) return ($(bad[0]) || form.querySelector(`input[name="${bad[0]}"]`)).focus();
    const oz = +$('weight').value, label = $('submit').textContent;
    $('submit').disabled = true;
    $('submit').textContent = 'Saving…';
    try {
      // The same key is reused on retry, so a dropped connection can't create a double bet.
      state = await call({
        editKey, name: $('name').value, date: $('date').value, time: $('time').value,
        lb: Math.floor(oz / 16), oz: oz % 16, length: $('length').value,
        sex: picked('sex'), hair: picked('hair'), hairColor: picked('hairColor'), eyes: picked('eyes'),
        message: $('message').value,
      });
      remember(state.savedId, editKey);
      editKey = null;
      formOpen = false;
      render();
      $('placed').scrollIntoView({ block: 'center' });
    } catch (e) {
      $('formError').textContent = e.friendly ? e.message : 'That did not go through. Your answers are still here, so try again.';
      $('submit').textContent = label;
    } finally {
      $('submit').disabled = false;
    }
  });
  function startForm(guess) {
    formOpen = true;
    openForm(guess);
    render();
    $('bet').scrollIntoView();
    $('name').focus({ preventScroll: true });
  }
  $('another').onclick = () => startForm(null);
  $('cancel').onclick = () => { formOpen = false; editKey = null; render(); };

  // ---------- page ----------
  function slip(g, tag, editable) {
    const n = el(tag, 'slip',
      el('div', 'slip-top', el('span', 'slip-name', g.name), el('span', 'slip-date', shortDate(g.date))),
      el('p', 'slip-facts', describe(g)),
      g.message && el('p', 'slip-note', `Name ideas: ${g.message}`));
    if (editable) {
      const b = el('button', 'plain', 'Change this bet');
      b.type = 'button';
      b.onclick = () => startForm(g);
      n.append(b);
    }
    return n;
  }

  function renderChart(guesses) {
    const due = state.settings.dueDate;
    const days = guesses.map(g => g.date).concat(due || []).sort();
    const start = Date.parse(days[0]), end = Date.parse(days[days.length - 1]);
    const DAY = 86400000;
    // One wild guess months away would make the chart unreadable, so skip it then.
    $('calendar').hidden = !guesses.length || (end - start) / DAY > 90;
    if ($('calendar').hidden) return;
    const cols = [];
    for (let t = start - DAY; t <= end + DAY; t += DAY) {
      const iso = new Date(t).toISOString().slice(0, 10);
      const col = el('div', 'day');
      for (const g of guesses.filter(x => x.date === iso)) {
        const dot = el('span', 'dot' + (mine[g.id] ? ' mine' : ''), initials(g.name));
        dot.title = `${g.name}, ${shortDate(iso)}`;
        col.append(dot);
      }
      if (iso === due) col.append(el('span', 'dot due', 'Due'));
      const dayNum = iso.slice(8).replace(/^0/, '');
      const label = el('time', '', dayNum, (!cols.length || dayNum === '1') ? el('b', '', fmtDate(iso, { month: 'short' })) : '');
      label.dateTime = iso;
      col.append(label);
      cols.push(col);
    }
    $('chart').replaceChildren(...cols);
  }

  function renderSummary(guesses) {
    if (guesses.length < 2) return $('summary').replaceChildren();
    const avg = list => list.reduce((s, x) => s + x, 0) / list.length;
    const avgDate = new Date(avg(guesses.map(g => Date.parse(g.date)))).toISOString().slice(0, 10);
    let line = `On average you’re all betting on ${longDate(avgDate)}`;
    const oz = guesses.map(BabyScoring.ounces).filter(x => x != null);
    if (shown('weight') && oz.length) line += ` at ${fmtWeight(Math.round(avg(oz)))}`;
    line += '.';
    const sexed = guesses.filter(g => g.sex);
    if (shown('sex') && sexed.length) {
      const girls = sexed.filter(g => g.sex === 'Girl').length;
      line += ` ${girls} say girl, ${sexed.length - girls} say boy.`;
    }
    $('summary').textContent = line;
  }

  function render() {
    const { settings, results, open } = state;
    const guesses = [...state.guesses].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    const born = !!results.date;
    const myGuesses = guesses.filter(g => mine[g.id]);
    const showForm = open && (formOpen || !myGuesses.length);
    if (showForm && !editKey) openForm(null);

    $('headline').textContent = born ? `${settings.nickname} is here!` : `When will ${settings.nickname} arrive?`;
    document.title = $('headline').textContent;
    if (born) {
      const facts = describe(results);
      $('subhead').textContent = `Born ${longDate(results.date)}${facts ? ': ' + facts : ''}.`;
    } else {
      $('subhead').textContent = [
        settings.dueDate && `Due ${longDate(settings.dueDate)}.`,
        !open ? 'Betting is closed. Now we wait.' : settings.closeDate && `Bets close at the end of ${longDate(settings.closeDate)}.`,
      ].filter(Boolean).join(' ') || 'Place your bet on the big day.';
    }

    $('prize').hidden = !settings.stakes;
    $('prizeText').textContent = settings.stakes;
    document.querySelectorAll('[data-q]').forEach(n => { n.hidden = !shown(n.dataset.q); });
    syncForm();
    $('bet').hidden = !showForm;
    $('cancel').hidden = !myGuesses.length;
    $('placed').hidden = !open || showForm || !myGuesses.length;
    $('mySlips').replaceChildren(...myGuesses.map(g => slip(g, 'div', true)));

    $('leaders').hidden = !born || !guesses.length;
    if (born) {
      $('leaderList').replaceChildren(...BabyScoring.leaderboard(guesses, results, settings.hidden).map(r =>
        el('li', r.rank === 1 ? 'win' : '',
          el('span', 'rank', String(r.rank)), el('span', 'who', r.guess.name), el('span', 'total', String(r.total)),
          el('span', 'parts', r.parts.map(p => `${p.label} ${p.points}/${p.max}`).join(', ')))));
    }

    renderChart(guesses);
    $('all').hidden = false;
    const count = state.count ?? guesses.length;
    const plural = `${count} bet${count === 1 ? '' : 's'}`;
    $('slips').replaceChildren(...guesses.map(g => slip(g, 'li')));
    if (state.guessesHidden) {
      $('allTitle').textContent = count ? `${plural} placed so far` : 'No bets yet';
      $('summary').textContent = count ? 'Place yours to see everyone else’s.' : 'Yours will be the first.';
    } else {
      $('allTitle').textContent = count ? `All ${plural}` : 'No bets yet';
      renderSummary(guesses);
      if (!count && open) $('summary').textContent = 'Yours will be the first.';
    }

    $('rules').hidden = false;
    $('ruleRows').replaceChildren(...BabyScoring.activeRules(settings.hidden).map(r =>
      el('tr', '', el('td', '', r.label), el('td', '', String(r.max)), el('td', '', r.rule))));
  }

  load();
})();

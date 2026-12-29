/* Kopi Labs landing page behaviour.
   Sections, in order: sample data, hero demo, calculator, pricing, nav menu, smooth scroll.
   Anything that moves respects the visitor's "reduce motion" setting (the `reduce` flag below):
   those visitors see the finished state with no animation. */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- sample data per industry (all names made up) ----------
     One entry per tab in the hero demo (Tuition, Music, Dance: the January pilot types).
     Each has the chat lines, the slot buttons, and the week shown in Kopi Hub:
     week is [day (0 = Monday), start hour, length in hours, title, colour]; free is where the slot buttons sit.
     The colour is also the person teaching: 0, 1 or 2 in staff. who and by are the student and the parent who booked.
     Do not put real customer or business names here. */
  const DATA = {
    tuition: {
      biz: 'Learning Centre', staff: ['Ms Tan', 'Mr Lee', 'Ms Devi'], role: 'Tutor', who: 'Ethan Lim', by: 'Mrs Lim',
      ask: 'Hi, got trial class for P5 Maths this week?',
      offer: 'Yes! Free P5 Maths trial slots:',
      options: ['Fri 6pm', 'Sat 10am', 'Sat 2pm'], pick: 1,
      booked: 'Booked: <b>P5 Maths trial, Sat 10am</b> with Ms Tan. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: P5 Maths trial tomorrow at 10am. Still coming?',
      toast: 'Reminder sent for the Sat 10am trial',
      title: 'P5 Maths', free: [[4, 18], [5, 10], [5, 14]],
      week: [[0, 16, 1.5, 'P6 Maths', 0], [1, 15, 1.5, 'Science', 1], [1, 17, 1.5, 'P4 Maths', 0], [2, 16, 1.5, 'Chem', 1], [3, 17.5, 1.5, 'Science', 2], [4, 14, 1.5, 'P4 Maths', 0], [4, 16, 1.5, 'English', 2], [5, 11.5, 1.5, 'P6 Maths', 0], [5, 16, 1.5, 'A Maths', 1], [6, 11, 1.5, 'Science', 2], [6, 14, 2, 'Chem', 1]]
    },
    music: {
      biz: 'Mellow Keys Music', staff: ['Mr Wong', 'Ms Koh', 'Mr Aziz'], role: 'Teacher', who: 'Ryan Goh', by: 'Mr Goh', solo: true,
      ask: 'Hi, any piano trial lesson for my son this week?',
      offer: 'Yes! Free piano trial slots with Mr Wong:',
      options: ['Fri 6pm', 'Sat 11am', 'Sun 3pm'], pick: 1,
      booked: 'Booked: <b>Piano trial, Sat 11am</b> with Mr Wong. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: piano trial tomorrow at 11am. Still coming?',
      toast: 'Reminder sent for the Sat 11am trial',
      title: 'Piano', free: [[4, 18], [5, 11], [6, 15]],
      week: [[0, 17, 1, 'Violin', 1], [1, 16, 1, 'Piano', 0], [1, 18, 1, 'Violin', 1], [2, 15, 1, 'Piano', 0], [3, 16, 1.5, 'Guitar', 2], [4, 15, 1, 'Violin', 1], [4, 17, 1, 'Piano', 0], [5, 13, 1.5, 'Violin', 1], [5, 16, 1.5, 'Guitar', 2], [6, 11, 1, 'Piano', 0], [6, 13, 1, 'Violin', 1]]
    },
    dance: {
      biz: 'Stepwise Dance Studio', staff: ['Coach Aisha', 'Ms Chen', 'Coach Dan'], role: 'Teacher', who: 'Chloe Ng', by: 'Mdm Ng',
      ask: 'Hi, got trial for the kids hip hop class?',
      offer: 'Yes! Kids Hip Hop (7 to 10 yrs) trial slots:',
      options: ['Fri 6pm', 'Sat 10am', 'Sat 2pm'], pick: 2,
      booked: 'Booked: <b>Kids Hip Hop trial, Sat 2pm</b> with Coach Aisha. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: Kids Hip Hop trial tomorrow at 2pm. Still coming?',
      toast: 'Reminder sent for the Sat 2pm trial',
      title: 'Hip Hop', free: [[4, 18], [5, 10], [5, 14]],
      week: [[0, 17, 1.5, 'Ballet', 1], [1, 16, 1.5, 'Jazz', 2], [2, 17, 1.5, 'Hip Hop', 0], [3, 16, 1.5, 'Ballet', 1], [4, 13, 1.5, 'Ballet', 1], [4, 15, 1.5, 'K-pop', 2], [5, 11.5, 1.5, 'Jazz', 2], [5, 16, 1.5, 'Hip Hop', 0], [6, 10.5, 1.5, 'Ballet', 1], [6, 14, 1.5, 'K-pop', 2]]
    }
  };

  /* ---------- hero demo ----------
     Plays the four steps once: customer asks, bot offers free slots, booked and locked,
     reminder goes out. Then the dashboard is the visitor's to click (see "try it" below).
     It waits until the demo is on screen. Clicking a tab restarts it with that industry's data. */
  const chat = $('#chat'), week = $('#hub-week'), count = $('#hub-count'), toast = $('#toast');
  const field = $('#tg-field'), sub = $('#biz-sub'), stepNow = $('#step-now');
  const steps = $$('#steps li');
  const segBtns = $$('.seg button');
  let current = 'tuition';
  let runId = 0;
  // The demo plays once, so it waits until the chat and dashboard are on screen and the browser tab is open.
  let inView = !('IntersectionObserver' in window);
  const isVisible = () => inView && !document.hidden;

  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wait = (ms, id) => new Promise((res, rej) => setTimeout(() => (id === runId ? res() : rej('stop')), ms));
  const waitVisible = (id) => new Promise((res, rej) => {
    const tick = () => { if (id !== runId) return rej('stop'); isVisible() ? res() : setTimeout(tick, 300); };
    tick();
  });

  function add(html, cls) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    chat.appendChild(el);
    return el;
  }
  // Telegram-style message: text, then the time (and read ticks on the customer's own messages).
  // A customer's message starts with one tick ("sent") and gets the second tick once the bot replies.
  const TICKS = '<svg class="tk" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 6.6l3.2 3.1 6.4-6.5"/><path class="t2" d="M7.2 8.7l1 1 6.4-6.5"/></svg>';
  const msg = (html, side, time) =>
    add(`${html}<span class="tm">${time}${side === 'out' ? TICKS : ''}</span>`, 'msg ' + side + (side === 'out' ? ' sent' : ''));
  // inline buttons under the bot's message, like Telegram's
  const keyboard = (opts, two) => add(opts.map((o) => `<span>${esc(o)}</span>`).join(''), 'kb' + (two ? ' two' : ''));

  // the customer types into the message box, letter by letter
  async function typeInput(text, id) {
    field.textContent = '';
    field.classList.add('on');
    for (const ch of text) { field.textContent += ch; await wait(24, id); }
    await wait(300, id);
    field.textContent = 'Message';
    field.classList.remove('on');
  }
  // the bot "typing…" shows in the chat header, as in Telegram
  async function botTyping(ms, id) {
    sub.textContent = 'typing…';
    sub.classList.add('is-typing');
    await wait(ms, id);
    sub.textContent = 'bot';
    sub.classList.remove('is-typing');
  }

  // The calendar: Monday to Sunday, 10am to 7pm, drawn like the real one in Kopi Hub.
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], FROM = 10, HOURS = 9, MON = 14;
  // The customer writes on Thursday night; the reminder, and what visitors click around in, is Friday morning.
  const THU = 3, FRI = 4;
  const clock = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  const full = (h) => `${Math.floor(h) % 12 || 12}:${h % 1 ? '30' : '00'}${h < 12 ? 'am' : 'pm'}`;
  const block = (start, len, title, sub, cls, key) => {
    const tag = key === undefined ? 'div' : 'button';   // lessons can be clicked; "Free" and "Holding" can't
    return `<${tag} class="ev ${cls}"${key === undefined ? '' : ` type="button" data-open="${key}"`} style="top:${(start - FROM) / HOURS * 100}%;height:calc(${len / HOURS * 100}% - 2px)"><b>${esc(title)}</b><span>${sub}</span></${tag}>`;
  };
  function renderWeek(d) {
    const wk = (i) => (i < 4 ? ' wkday' : '');
    week.innerHTML = '<div class="hd"></div>' + DAYS.map((n, i) => `<div class="hd${wk(i)}">${n}<b>${MON + i}</b></div>`).join('') +
      `<div class="hr">${Array.from({ length: HOURS }, (_, i) => `<span>${clock(FROM + i)}</span>`).join('')}</div>` +
      DAYS.map((_, i) => `<div class="day${wk(i)}">${d.week.map(([day, s, len, t, c], k) => (day === i ? block(s, len, t, full(s), 't' + c, k) : '')).join('')}</div>`).join('');
  }
  function setToday(n) {
    ['.hd:not(:first-child)', '.day'].forEach((s) => $$(s, week).forEach((e, i) => e.classList.toggle('today', i === n)));
  }
  // the slots the bot offers, then the one that is tapped: 'free', 'held' or 'new'
  let spot = 1;   // which of the free slots the new booking is in
  function showSlots(d, state) {
    $$('.free, .held, .new', week).forEach((e) => e.remove());
    const days = $$('.day', week);
    d.free.forEach(([day, s], i) => {
      if (state !== 'free' && i !== spot) return;
      days[day].insertAdjacentHTML('beforeend', state === 'new' ? block(s, 1, d.title, full(s), 't0 new', 'new') : block(s, 1, state === 'held' ? 'Holding' : 'Free', full(s), state));
    });
  }
  // How it works stepper: steps before n are done (filled), step n is current, the rest wait.
  // n = -1 clears it; n = 4 marks all four done.
  function stepTo(n) {
    steps.forEach((li, i) => {
      li.classList.toggle('done', i < n);
      li.classList.toggle('on', i === n);
      const fill = li.querySelector('.link i');
      if (fill) fill.style.width = i <= n ? '100%' : '0';
    });
    // phones hide the step descriptions, so show the current one in a line under the stepper
    stepNow.textContent = n >= 0 && n < steps.length ? steps[n].querySelector('.d').textContent : '';
  }
  const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
  let toastTimer;
  function showToast(text, icon = TICK) {
    toast.innerHTML = icon + esc(text);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
  }

  // the line in the calendar's header: how many lessons this week, and the busiest day (Saturday wins a tie)
  function setCount(d, booked) {
    const all = lessons(d, booked), on = (i) => all.filter((l) => l.day === i).length;
    const top = [5, 6, 4, 3, 2, 1, 0].reduce((a, i) => (on(i) > on(a) ? i : a));
    count.classList.toggle('bump', booked);
    count.textContent = all.length;
    $('#hub-busy').textContent = `${DAYS[top]}, ${MON + top} Dec (${on(top)})`;
  }

  /* ---------- try it: the sample dashboard ----------
     What works: Today, Calendar, opening a lesson, and moving the new booking to another free slot.
     Clicking while the demo is still playing skips to its end first. Nothing is saved or sent. */
  const hub = $('#hub'), panel = $('#hub-panel'), tryLine = $('#hub-try');
  let yours = false;       // true once the demo has finished and the visitor is in charge
  // the bar on top of the dashboard: from the start it says you can try it, then "Your turn!" once the demo is over
  const REPLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/></svg>Replay<i>&nbsp;demo</i>';
  const say = (title, text) => { tryLine.innerHTML = `<p><b>${title}</b> <span>${text}</span></p><button type="button" ${yours ? 'data-replay' : 'data-try'}>${yours ? REPLAY : 'Try it now'}</button>`; };
  const yourTurn = (v) => say('Your turn!', v === 'today' ? 'Tap any lesson to open it.' : 'Tap the new booking, or open Today.');
  let opener = null;       // the lesson whose details are open, to give the focus back
  const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  function lessons(d, booked = true) {
    const list = d.week.map(([day, s, len, title, c], key) => ({ key, day, s, len, title, c, who: d.solo ? '1 student' : `${4 + (key * 3) % 5} students` }));
    if (booked) list.push({ key: 'new', day: d.free[spot][0], s: d.free[spot][1], len: 1, title: d.title, c: 0, who: d.who });
    return list.sort((a, b) => a.day - b.day || a.s - b.s);
  }
  function renderToday(d) {
    const all = lessons(d), today = all.filter((l) => l.day === FRI), next = all.filter((l) => l.day === FRI + 1);
    const row = (l, time, title, text, tag = '') => `<button type="button" class="hub-row" data-open="${l.key}"><time>${time}</time><span><b>${esc(title)}</b><small>${text}</small></span>${tag}</button>`;
    const trial = '<i class="tag">Trial</i>';
    const fullness = [['Fri', 70], ['Sat', 85], ['Sun', 60], ['Mon', 45], ['Tue', 55]];
    $('#hub-today').innerHTML = `
      <div class="hub-band"><div><b>Good morning</b><p>Fri, ${MON + FRI} Dec · ${today.length} lessons today · nothing needs you</p></div></div>
      <div class="hub-kpis">${[['Lessons', all.length, 'booked this week'], ['Turned up', '96%', '1 no-show'], ['New customers', 5, 'joined this week'], ['Value attended', '$1,240', 'at your list prices']].map(([a, b, c]) => `<div><small>${a}</small><strong>${b}</strong><span>${c}</span></div>`).join('')}</div>
      <div class="hub-cols">
        <div><section><h3>Today's lessons</h3>${today.map((l) => row(l, full(l.s), l.title, `<i class="pt t${l.c}"></i>${esc(d.staff[l.c])} · ${esc(l.who)}`, l.key === 'new' ? trial : '')).join('')}<p>Tomorrow: ${next.length} lessons, first at ${full(next[0].s)}</p></section>
        <section><h3>To do</h3><p>All caught up.</p></section></div>
        <div><section><h3>New enquiries<small>last 24 hours</small></h3>${row({ key: 'new' }, '10:41pm', d.by, `${esc(d.title)}, ${esc(d.options[spot])}`, trial)}</section>
        <section><h3>How full you are</h3><ul>${fullness.map(([n, p]) => `<li>${n}<span><i style="width:${p}%"></i></span><b>${p}%</b></li>`).join('')}</ul></section></div>
      </div>`;
  }
  function showView(v) {
    $('#hub-calendar').hidden = v !== 'calendar';
    $('#hub-today').hidden = v !== 'today';
    if (yours) yourTurn(v);
    $$('.hub-side [data-go], .hub-tabs [data-go]').forEach((b) => {
      const on = b.dataset.go === v;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  function closePanel() {
    if (panel.hidden) return;
    panel.hidden = true;
    const back = opener && $$(`[data-open="${opener}"]`, hub).find((e) => e.offsetParent);
    back?.focus({ preventScroll: true });
    opener = null;
  }
  function openPanel(d, key) {
    const l = lessons(d).find((x) => String(x.key) === key), isNew = key === 'new';
    const past = l.day < FRI;
    panel.innerHTML = `
      <button type="button" class="hub-close" data-close>Close</button>
      <h3>${esc(l.title)}${isNew ? ' <i class="tag">Trial</i>' : ''}</h3>
      <p>${LONG[l.day]}, ${MON + l.day} December<br>${full(l.s)} to ${full(l.s + l.len)}</p>
      <p>${d.role}: <b>${esc(d.staff[l.c])}</b></p>
      <div class="hub-who"><b>${esc(l.who)}</b>${isNew ? `<span>Booked by ${esc(d.by)}</span>` : ''}${past ? '<i class="tag ok">Attended</i>' : ''}</div>
      ${isNew ? `<p>Move to another free time:</p><div class="hub-move">${d.options.map((o, i) => (i === spot ? '' : `<button type="button" data-move="${i}">${esc(o)}</button>`)).join('')}</div>` : ''}`;
    panel.hidden = false;
    opener = key;
    $('[data-close]', panel).focus({ preventScroll: true });
  }
  // the demo is over: the dashboard is theirs
  function handOver() {
    yours = true;
    hub.classList.add('yours');
    yourTurn('calendar');
  }
  hub.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go], [data-open], [data-move], [data-close], [data-replay], [data-try]');
    if (!b) return;
    if ('replay' in b.dataset) {
      const top = stage.getBoundingClientRect().top - 90;   // phones: the chat is above the dashboard, so go back up to it
      if (top < -120) window.__lenis ? window.__lenis.scrollTo(stage, { offset: -90 }) : window.scrollBy({ top, behavior: reduce ? 'auto' : 'smooth' });
      inView = true;
      return start(current);
    }
    const d = DATA[current], { go, open, move } = b.dataset;
    if (!yours) { runId++; finalState(d); toast.classList.remove('show'); }
    // each pulsing hint stops once it has been used (styles.css: did-today, did-open, did-move)
    if (go === 'today') hub.classList.add('did-today');
    if (open === 'new') hub.classList.add('did-open');
    if (move) hub.classList.add('did-move');
    if (go === 'more') return showToast(`${b.closest('.hub-side') ? b.textContent.trim() + ' is' : "That's"} in the full dashboard. Book a demo to see it.`, '');
    if (go) { closePanel(); if (go === 'today') renderToday(d); showView(go); return; }
    if (open) return openPanel(d, open);
    if (move) {
      spot = +move;
      showSlots(d, 'new'); setCount(d, true); renderToday(d);
      closePanel();
      return showToast(`Moved to ${d.options[spot]}`);
    }
    closePanel();
  });
  hub.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

  function reset(d) {
    chat.innerHTML = '';
    toast.classList.remove('show');
    field.textContent = 'Message';
    field.classList.remove('on');
    sub.textContent = 'bot';
    sub.classList.remove('is-typing');
    $('#biz-name').textContent = d.biz;
    $('#hub-biz').textContent = d.biz;
    $('#hub-mark').textContent = d.biz.split(' ').slice(0, 2).map((w) => w[0]).join('');
    yours = false;
    hub.classList.remove('yours', 'did-today', 'did-open', 'did-move');
    say('You can play with this.', 'Watch first, or jump in.');
    opener = null;
    closePanel();
    showView('calendar');
    spot = d.pick;
    renderWeek(d);
    setToday(THU);
    setCount(d, false);
    add('Today', 'daymark');
  }

  // The four steps. Each has `run` (animated) and `snap` (jump straight to its end state),
  // so a visitor can click any step to replay from there.
  const REMIND_BTNS = ["I'll be there", 'Change my slot'];
  const S = {};
  const STEPS = [
    { // 1. customer asks (late at night: the bot answers any hour)
      run: async (d, id) => { await typeInput(d.ask, id); S.q = msg(esc(d.ask), 'out', '10:41 PM'); await wait(700, id); },
      snap: (d) => { S.q = msg(esc(d.ask), 'out', '10:41 PM'); }
    },
    { // 2. bot offers only the free slots, as buttons
      run: async (d, id) => { await botTyping(900, id); S.q.classList.remove('sent'); msg(esc(d.offer), 'in', '10:41 PM'); S.kb = keyboard(d.options); showSlots(d, 'free'); await wait(1800, id); },
      snap: (d) => { S.q.classList.remove('sent'); msg(esc(d.offer), 'in', '10:41 PM'); S.kb = keyboard(d.options); showSlots(d, 'free'); }
    },
    { // 3. customer taps a slot: held, then booked into Kopi Hub
      run: async (d, id) => {
        S.kb.children[d.pick].classList.add('hit'); showSlots(d, 'held'); await wait(700, id);
        msg(d.booked, 'in', '10:42 PM'); showSlots(d, 'new'); setCount(d, true); await wait(2500, id);
      },
      snap: (d) => { S.kb.children[d.pick].classList.add('hit'); msg(d.booked, 'in', '10:42 PM'); showSlots(d, 'new'); setCount(d, true); }
    },
    { // 4. reminder the day before, with one-tap replies
      run: async (d, id) => {
        add(esc(d.remindDay), 'daymark'); setToday(FRI); await wait(500, id);
        msg(esc(d.remind), 'in', '10:00 AM'); keyboard(REMIND_BTNS, true); showToast(d.toast); await wait(1800, id);
      },
      snap: (d) => { add(esc(d.remindDay), 'daymark'); setToday(FRI); msg(esc(d.remind), 'in', '10:00 AM'); keyboard(REMIND_BTNS, true); showToast(d.toast); }
    }
  ];

  // visitors who prefer reduced motion see the finished booking (or the step they chose), no animation
  function finalState(d, upTo = 3) {
    reset(d);
    for (let k = 0; k <= upTo; k++) STEPS[k].snap(d);
    stepTo(upTo === 3 ? 4 : upTo);
    if (upTo === 3) handOver();
  }

  async function play(id, from = 0) {
    const d = DATA[current];
    try {
      reset(d);
      await waitVisible(id);
      stepTo(-1);
      for (let k = 0; k < from; k++) STEPS[k].snap(d);   // jump to the chosen step
      if (!from) await wait(600, id);
      for (let k = from; k < STEPS.length; k++) { stepTo(k); await STEPS[k].run(d, id); }
      stepTo(4);
      handOver();
    } catch (e) { /* a newer run took over */ }
  }

  // click (or Enter/Space) on a step: replay from that step
  steps.forEach((li, k) => {
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', 'Replay step ' + (k + 1) + ': ' + li.querySelector('b').textContent);
    const go = () => { runId++; inView = true; if (reduce) finalState(DATA[current], k); else play(runId, k); };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });

  function start(ind) {
    current = ind;
    runId++;
    segBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ind === ind)));
    if (reduce) { finalState(DATA[ind]); return; }
    play(runId);
  }

  segBtns.forEach((b) => b.addEventListener('click', () => { inView = true; start(b.dataset.ind); }));

  const stage = $('.stage-body');
  if ('IntersectionObserver' in window && stage) {
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: 0.35 }).observe(stage);
  }

  start('tuition');

  /* ---------- calculator ----------
     Hours saved a month = chats a day x minutes per chat x 30 days / 60 x share the bot handles.
     A rough estimate for the sales chat, not a promise. */
  const rC = $('#r-chats'), rM = $('#r-mins'), rS = $('#r-share');
  function fill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); }
  function calc() {
    const chats = +rC.value, mins = +rM.value, share = +rS.value;
    const hours = Math.round((chats * mins * 30 / 60) * share / 100);
    $('#o-chats').textContent = chats;
    $('#o-mins').textContent = mins + ' min';
    $('#o-share').textContent = share + '%';
    $('#o-hours').textContent = hours;
    const days = Math.round(hours / 8);
    $('#o-days').textContent = days >= 1
      ? `That's about ${days} full working day${days === 1 ? '' : 's'} a month.`
      : `That's about ${Math.max(1, Math.round(hours * 60 / 4.3))} minutes a week.`;
    [rC, rM, rS].forEach(fill);
  }
  [rC, rM, rS].forEach((r) => r?.addEventListener('input', calc));
  if (rC) calc();

  /* ---------- pricing (DRAFT until Rif confirms) ----------
     PLANS below is the single place to change plan names, prices and features; the cards
     are built from it. YEARLY_OFF is the yearly discount (placeholder 20%).
     Monthly / Yearly switch: yearly rolls each price down to its per-month amount and shows
     "billed yearly, S$X a year" plus a "20% off" badge. */
  const ICONS = {
    bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    store: '<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-6h6v6"/>',
    cup: '<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5v2M12 3.5v2"/>',
    users: '<circle cx="9" cy="9" r="3.5"/><path d="M3 19c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5M16 6.5a3 3 0 0 1 0 5.5M18 14.8c1.5.6 2.5 1.9 3 4.2"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    branch: '<path d="M3 20h18M5 20V10l4-3 4 3v10M13 20v-7l3-2 3 2v7"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>'
  };
  const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
  const CHK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const YEARLY_OFF = 0.2; // draft idea, not decided

  const PLANS = [
    { name: 'Kopi-O', info: 'For one location', desc: 'For one location getting started with bookings in chat.', m: 79, btn: 'Ask about Kopi-O',
      feats: [['bot', 'Booking assistant on Telegram'], ['bell', 'FAQ answers and reminders'], ['store', 'Kopi Hub for one location']] },
    { name: 'Kopi', info: 'For growing teams', desc: 'For centres and studios with a growing team.', m: 149, btn: 'Ask about Kopi', rec: true,
      feats: [['cup', 'Everything in Kopi-O'], ['users', 'Team logins for your staff'], ['sliders', 'Booking rules and custom fields'], ['store', 'Import your customer list'], ['bell', 'Follow-ups and documents']] },
    { name: 'Kopi Gao', info: 'For the full picture', desc: 'For bigger businesses that want the full picture.', m: 249, btn: 'Talk to us',
      feats: [['cup', 'Everything in Kopi'], ['sliders', 'Reports: no-shows, busy times'], ['users', 'Activity log: who changed what'], ['help', 'Priority help from us'], ['branch', 'Several branches (coming soon)']] }
  ];
  const INCLUDES = ['Book, move and cancel with buttons', 'Daily summary of tomorrow', 'Staff alerts in Telegram'];
  const perMonth = (p, f) => (f === 'yearly' ? Math.round(p.m * (1 - YEARLY_OFF)) : p.m);

  function rollHTML(len) {
    return Array.from({ length: len }, () => '<span class="d"><span class="s">' + '0123456789'.split('').map((n) => `<span>${n}</span>`).join('') + '</span></span>').join('');
  }
  function setRoll(el, value) {
    const str = value.toLocaleString('en-SG');
    el.setAttribute('aria-label', 'S$' + str);
    const shape = str.replace(/\d/g, '0');
    if (el.dataset.shape !== shape) {
      el.innerHTML = '<span aria-hidden="true" style="display:inline-flex">' + str.split('').map((ch) => (/\d/.test(ch) ? rollHTML(1) : `<span class="c">${ch}</span>`)).join('') + '</span>';
      el.dataset.shape = shape;
    }
    const strips = el.querySelectorAll('.s');
    let i = 0;
    str.split('').forEach((ch) => { if (/\d/.test(ch)) strips[i++].style.transform = `translateY(-${+ch}em)`; });
  }

  const g1 = $('#p1-grid');
  g1.innerHTML = PLANS.map((p, i) => `
    <div class="rv" data-i="${i}"><article class="c1${p.rec ? ' rec' : ''}">
      <div class="c1-top"><h3>${p.name}</h3><span class="badges">${p.rec ? '<span class="badge">Recommended</span>' : ''}<span class="badge off" hidden>${Math.round(YEARLY_OFF * 100)}% off</span></span></div>
      <p class="c1-desc">${p.desc}</p>
      <div class="c1-price">S$<span class="roll" data-plan="${i}"></span><small>/month</small></div>
      <p class="c1-bill">billed monthly</p>
      <a class="c1-btn" href="https://t.me/jjjjhhhhhh" target="_blank" rel="noopener">${p.btn}</a>
      <ul class="c1-feats">${p.feats.map(([k, t]) => `<li>${ico(k)}${t}</li>`).join('')}</ul>
      <div class="c1-inc"><h4>Every plan includes:</h4><ul>${INCLUDES.map((t) => `<li><span class="chk">${CHK}</span>${t}</li>`).join('')}</ul></div>
    </article></div>`).join('');
  const thumb = $('.p1-thumb');
  function moveThumb() {
    const on = $('.p1-switch button[aria-pressed="true"]');
    if (!on || !on.offsetWidth) return;
    thumb.style.left = on.offsetLeft + 'px';
    thumb.style.width = on.offsetWidth + 'px';
  }
  function setFreq(f) {
    $$('.freq button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.freq === f)));
    $$('#p1-grid .roll').forEach((el) => setRoll(el, perMonth(PLANS[+el.dataset.plan], f)));
    $$('#p1-grid .c1-bill').forEach((el, i) => {
      el.textContent = f === 'yearly'
        ? `billed yearly, S$${(perMonth(PLANS[i], f) * 12).toLocaleString('en-SG')} a year`
        : 'billed monthly';
    });
    $$('#p1-grid .off').forEach((el) => { el.hidden = f !== 'yearly'; });
    moveThumb();
  }
  $$('.freq button').forEach((b) => b.addEventListener('click', () => setFreq(b.dataset.freq)));
  window.addEventListener('resize', moveThumb);
  setFreq('monthly');

  // fade the pricing section in, one piece after another, the first time it scrolls into view
  const rvs = $$('.pv1 .rv');
  const reveal = () => rvs.forEach((el, i) => { el.style.transitionDelay = (i * 0.12) + 's'; el.classList.add('in'); });
  if (reduce || !('IntersectionObserver' in window)) reveal();
  else {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { reveal(); io.disconnect(); } }, { threshold: 0.2 });
    io.observe($('.pv1'));
  }

  document.fonts?.ready.then(moveThumb);

  /* ---------- nav: adds a shadow once you scroll, and opens/closes the phone menu ---------- */
  const nav = $('#nav'), toggle = $('.nav-toggle'), mnav = $('#mnav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    toggle.setAttribute('aria-label', open ? 'Open menu' : 'Close menu');
    mnav.hidden = open;
  });
  $$('#mnav a').forEach((a) => a.addEventListener('click', () => {
    toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Open menu'); mnav.hidden = true;
  }));

  /* ---------- scroll reveal ----------
     Each section plays one small moment, once, the first time it is reached; the look of each is in
     styles.css under "scroll reveal". Only things still below the screen are hidden (class "mo"), and only
     by this script, so without it, or with "reduce motion" on, the whole page is simply there. */
  if (!reduce && 'IntersectionObserver' in window) {
    const below = (el) => el.getBoundingClientRect().top > window.innerHeight;
    const watch = (els, play) => {
      const io = new IntersectionObserver((seen) => seen.forEach((e) => {
        if (e.isIntersecting) { io.unobserve(e.target); play(e.target); }
      }), { rootMargin: '0px 0px -14% 0px' });
      els.forEach((el) => io.observe(el));
    };

    // icons draw themselves: every line counts as length 1, whatever its real size
    $$('.who-ic svg *, .feats svg *, .fixes .mk path').forEach((line) => line.setAttribute('pathLength', '1'));

    // things that share a row follow each other by a beat (--i)
    ['.who li', '.fixes > li', '.feats > div', '.start li'].forEach((row) => $$(row).forEach((el, i) => el.style.setProperty('--i', i % 3)));
    $$('.menu dl').forEach((dl) => [...dl.children].forEach((el, i) => el.style.setProperty('--i', i)));

    const moments = $$('.sec .h2, .sec .sub, .who li, .fixes > li, .feats > div, .result, .board, .menu, .start li, .faq, .cta').filter(below);
    moments.forEach((el) => el.classList.add('mo'));
    watch(moments, (el) => el.classList.add('in'));

    // calculator: the sliders move up to their starting values and the hours climb with them
    const result = $('.result'), sliders = [rC, rM, rS];
    if (rC && below(result)) {
      const goal = sliders.map((r) => +r.value);
      const show = (k) => { sliders.forEach((r, i) => { r.value = +r.min + (goal[i] - r.min) * k; }); calc(); };
      let playing = true;
      const finish = () => { if (!playing) return; playing = false; show(1); result.setAttribute('aria-live', 'polite'); };
      result.setAttribute('aria-live', 'off'); // a screen reader hears the answer, not the counting
      show(0);
      sliders.forEach((r) => ['pointerdown', 'keydown', 'focus'].forEach((ev) => r.addEventListener(ev, finish)));
      watch([$('.sliders')], () => {
        const t0 = performance.now(), ms = 1400;
        const step = (t) => {
          if (!playing) return;
          const k = Math.min(1, Math.max(0, (t - t0) / ms));
          if (k === 1) { finish(); return; }
          show(1 - (1 - k) ** 4);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
  }

  // menu bar: a line sits under the part of the page you are reading
  if ('IntersectionObserver' in window) {
    const links = $$('.nav-links a[href^="#"]');
    const mid = new IntersectionObserver((seen) => seen.forEach((e) => {
      const a = links.find((x) => x.getAttribute('href') === '#' + e.target.id);
      if (e.isIntersecting) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }), { rootMargin: '-45% 0px -54% 0px' });
    links.forEach((a) => { const el = $(a.getAttribute('href')); if (el) mid.observe(el); });
  }

  /* ---------- smooth scroll ----------
     Uses the Lenis library (loaded from a CDN in index.html). If it fails to load, the page
     still works with normal scrolling. Menu links stop 76px above a section so the
     sticky nav does not cover the heading. */
  window.addEventListener('load', () => {
    if (reduce || typeof window.Lenis !== 'function') return;
    const lenis = new window.Lenis({ lerp: 0.11, wheelMultiplier: 1 });
    window.__lenis = lenis;
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      const el = id.length > 1 && document.querySelector(id);
      if (!el) return;
      e.preventDefault();
      lenis.scrollTo(el, { offset: id === '#top' ? -200 : -76 });
    }));
  });
})();

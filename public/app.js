/* Kopi Labs landing page behaviour.
   Sections, in order: sample data, hero demo, Friday night, calculator, pricing, nav menu, smooth scroll.
   Anything that moves respects the visitor's "reduce motion" setting (the `reduce` flag below):
   those visitors see the finished state with no animation. */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- sample data per industry (all names made up) ----------
     One entry per tab in the hero demo (Tuition, Music, Dance: the January pilot types).
     Each has the chat lines, the slot buttons, and the timetable rows shown in Kopi Hub.
     Do not put real customer or business names here. */
  const DATA = {
    tuition: {
      biz: 'Owlet Learning Centre', day: 'Sat, 19 Dec',
      ask: 'Hi, got trial class for P5 Maths this week?',
      offer: 'Yes! Free P5 Maths trial slots:',
      options: ['Thu 4pm', 'Sat 10am', 'Sat 2pm'], pick: 1,
      booked: 'Booked: <b>P5 Maths trial, Sat 10am</b> with Ms Tan. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: P5 Maths trial tomorrow at 10am. Still coming?',
      toast: 'Reminder sent for the Sat 10am trial',
      rows: [
        ['9:00am', 'Sec 3 Chemistry', 'Mr Lim · 6 students', 'booked'],
        ['10:00am', 'P5 Maths trial', 'Ms Tan · new parent', 'target'],
        ['11:30am', 'P6 Science', 'Ms Tan · 4 students', 'booked'],
        ['2:00pm', 'Open', 'Ms Tan', 'open']
      ]
    },
    music: {
      biz: 'Mellow Keys Music', day: 'Sat, 19 Dec',
      ask: 'Hi, any piano trial lesson for my son this week?',
      offer: 'Yes! Free piano trial slots with Mr Wong:',
      options: ['Wed 5pm', 'Sat 11am', 'Sun 3pm'], pick: 1,
      booked: 'Booked: <b>Piano trial, Sat 11am</b> with Mr Wong. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: piano trial tomorrow at 11am. Still coming?',
      toast: 'Reminder sent for the Sat 11am trial',
      rows: [
        ['10:00am', 'Grade 3 piano', 'Mr Wong · regular', 'booked'],
        ['11:00am', 'Piano trial', 'Mr Wong · new student', 'target'],
        ['1:00pm', 'Grade 5 violin', 'Ms Lee · regular', 'booked'],
        ['3:00pm', 'Open', 'Mr Wong', 'open']
      ]
    },
    dance: {
      biz: 'Stepwise Dance Studio', day: 'Sat, 19 Dec',
      ask: 'Hi, got trial for the kids hip hop class?',
      offer: 'Yes! Kids Hip Hop (7 to 10 yrs) trial slots:',
      options: ['Fri 6pm', 'Sat 10am', 'Sat 2pm'], pick: 2,
      booked: 'Booked: <b>Kids Hip Hop trial, Sat 2pm</b> with Coach Aisha. I\'ll remind you the day before.',
      remindDay: 'Friday', remind: 'Reminder: Kids Hip Hop trial tomorrow at 2pm. Still coming?',
      toast: 'Reminder sent for the Sat 2pm trial',
      rows: [
        ['10:00am', 'Ballet, ages 5 to 7', 'Coach Mei · 8 students', 'booked'],
        ['12:00pm', 'Contemporary', 'Coach Aisha · 10 students', 'booked'],
        ['2:00pm', 'Kids Hip Hop trial', 'Coach Aisha · new parent', 'target'],
        ['4:00pm', 'Open', 'Coach Aisha', 'open']
      ]
    }
  };

  /* ---------- hero demo ----------
     Plays the four steps on a loop: customer asks, bot offers free slots, booked and locked,
     reminder goes out. It pauses while the demo is off screen. Clicking a tab restarts it
     with that industry's data. */
  const chat = $('#chat'), slots = $('#slots'), toast = $('#toast');
  const field = $('#tg-field'), sub = $('#biz-sub'), stepNow = $('#step-now');
  const steps = $$('#steps li');
  const segBtns = $$('.seg button');
  let current = 'tuition';
  let runId = 0;
  // The demo pauses when it is scrolled off screen or the browser tab is hidden,
  // and carries on when both are true again.
  let inView = true;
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

  function tagFor(state) {
    if (state === 'booked') return '<span class="tag booked">Booked</span>';
    if (state === 'new') return '<span class="tag new">New booking</span>';
    if (state === 'held') return '<span class="tag held">Holding</span>';
    return '<span class="tag open">Free</span>';
  }
  function renderSlots(d, final) {
    slots.innerHTML = d.rows.map(([t, title, sub, st], i) => {
      const s = st === 'target' ? (final ? 'new' : 'open') : st;
      const shown = st === 'target' && !final ? 'Open' : title;
      const shownSub = st === 'target' && !final ? sub.split(' · ')[0] : sub;
      return `<li class="slot${s === 'open' ? ' is-open' : ''}" data-i="${i}"><time>${t}</time><span class="sw"><b>${esc(shown)}</b><span>${esc(shownSub)}</span></span>${tagFor(s)}</li>`;
    }).join('');
  }
  function setTarget(d, state) {
    const i = d.rows.findIndex((r) => r[3] === 'target');
    const li = slots.children[i];
    if (!li) return;
    const [, title, sub] = d.rows[i];
    li.classList.remove('is-open');
    li.querySelector('.sw').innerHTML = `<b>${esc(title)}</b><span>${esc(sub)}</span>`;
    li.querySelector('.tag').outerHTML = tagFor(state);
    if (state === 'new') li.classList.add('flash');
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
  function showToast(text) {
    toast.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>${esc(text)}`;
    toast.classList.add('show');
  }

  // Dashboard numbers: appointments, trials booked, new enquiries, waiting for staff.
  function stat(id, val) {
    const el = $('#st-' + id);
    if (el.textContent === String(val)) return;
    el.textContent = val;
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 1200);
  }
  function setStats(d, asked, booked) {
    const base = d.rows.filter((r) => r[3] === 'booked').length;
    stat('appts', base + (booked ? 1 : 0));
    stat('trials', booked ? 1 : 0);
    stat('enq', asked ? 1 : 0);
    stat('wait', 0);
  }

  function reset(d) {
    chat.innerHTML = '';
    toast.classList.remove('show');
    field.textContent = 'Message';
    field.classList.remove('on');
    sub.textContent = 'bot';
    sub.classList.remove('is-typing');
    $('#biz-name').textContent = d.biz;
    $('#hub-day').textContent = d.day;
    renderSlots(d, false);
    setStats(d, false, false);
    add('Today', 'daymark');
  }

  // The four steps. Each has `run` (animated) and `snap` (jump straight to its end state),
  // so a visitor can click any step to replay from there while the loop carries on.
  const REMIND_BTNS = ["I'll be there", 'Change my slot'];
  const S = {};
  const STEPS = [
    { // 1. customer asks (late at night: the bot answers any hour)
      run: async (d, id) => { await typeInput(d.ask, id); S.q = msg(esc(d.ask), 'out', '10:41 PM'); setStats(d, true, false); await wait(700, id); },
      snap: (d) => { S.q = msg(esc(d.ask), 'out', '10:41 PM'); setStats(d, true, false); }
    },
    { // 2. bot offers only the free slots, as buttons
      run: async (d, id) => { await botTyping(900, id); S.q.classList.remove('sent'); msg(esc(d.offer), 'in', '10:41 PM'); S.kb = keyboard(d.options); await wait(1800, id); },
      snap: (d) => { S.q.classList.remove('sent'); msg(esc(d.offer), 'in', '10:41 PM'); S.kb = keyboard(d.options); }
    },
    { // 3. customer taps a slot: held, then booked into Kopi Hub
      run: async (d, id) => {
        S.kb.children[d.pick].classList.add('hit'); setTarget(d, 'held'); await wait(700, id);
        msg(d.booked, 'in', '10:42 PM'); setTarget(d, 'new'); setStats(d, true, true); await wait(2500, id);
      },
      snap: (d) => { S.kb.children[d.pick].classList.add('hit'); msg(d.booked, 'in', '10:42 PM'); setTarget(d, 'new'); setStats(d, true, true); }
    },
    { // 4. reminder the day before, with one-tap replies
      run: async (d, id) => {
        add(esc(d.remindDay), 'daymark'); await wait(500, id);
        msg(esc(d.remind), 'in', '10:00 AM'); keyboard(REMIND_BTNS, true); showToast(d.toast); await wait(1800, id);
      },
      snap: (d) => { add(esc(d.remindDay), 'daymark'); msg(esc(d.remind), 'in', '10:00 AM'); keyboard(REMIND_BTNS, true); showToast(d.toast); }
    }
  ];

  // visitors who prefer reduced motion see the finished booking (or the step they chose), no animation
  function finalState(d, upTo = 3) {
    reset(d);
    for (let k = 0; k <= upTo; k++) STEPS[k].snap(d);
    stepTo(upTo === 3 ? 4 : upTo);
  }

  async function play(id, from = 0) {
    const d = DATA[current];
    try {
      for (;;) {
        await waitVisible(id);
        reset(d);
        stepTo(-1);
        for (let k = 0; k < from; k++) STEPS[k].snap(d);   // jump to the chosen step
        if (!from) await wait(600, id);
        for (let k = from; k < STEPS.length; k++) { stepTo(k); await STEPS[k].run(d, id); }
        stepTo(4);
        await wait(3600, id);
        from = 0;                                          // after a replay, loop from the start as normal
      }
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
    inView = true;
    segBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ind === ind)));
    if (reduce) { finalState(DATA[ind]); return; }
    play(runId);
  }

  segBtns.forEach((b) => b.addEventListener('click', () => start(b.dataset.ind)));

  const stage = $('.stage');
  if ('IntersectionObserver' in window && stage) {
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: 0.15 }).observe(stage);
  }

  start('tuition');

  /* ---------- Friday night ----------
     Lights up the three moments left to right as the line fills. Plays once when scrolled into view;
     "Play the night again" replays it. Reduced motion: everything shown at once. */
  const night = $('#night');
  if (night) {
    const mos = $$('.mo', night), fill = $('#night-fill');
    let nightRun = 0;
    const playNight = async () => {
      const id = ++nightRun;
      const nap = (ms) => new Promise((r) => setTimeout(r, ms));
      if (reduce) { mos.forEach((m) => m.classList.add('lit', 'won')); fill.style.width = '100%'; return; }
      mos.forEach((m) => m.classList.remove('lit', 'won')); fill.style.width = '0%';
      await nap(300);
      for (let k = 0; k < mos.length; k++) {
        if (id !== nightRun) return;
        fill.style.width = (k / (mos.length - 1)) * 100 + '%';
        mos[k].classList.add('lit');
        await nap(900);
        mos[k].classList.add('won');      // "With Kopi Hub" line and the visual's end state
        await nap(1300);
      }
    };
    $('#night-replay').addEventListener('click', playNight);
    if (reduce || !('IntersectionObserver' in window)) playNight();
    else {
      const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { playNight(); io.disconnect(); } }, { threshold: 0.35 });
      io.observe(night);
    }
  }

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
      feats: [['cup', 'Everything in Kopi-O'], ['users', 'More staff and providers'], ['sliders', 'Your own questions and fields']] },
    { name: 'Kopi Gao', info: 'For several branches', desc: 'For businesses running more than one branch.', m: 249, btn: 'Talk to us',
      feats: [['cup', 'Everything in Kopi'], ['branch', 'Several branches'], ['help', 'Priority help from us']] }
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

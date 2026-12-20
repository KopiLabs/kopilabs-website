/* Plays the 3D kopitiam at the top of the landing page.
   The still picture (poster.webp) is already on the page. It stays if the visitor prefers reduced motion,
   is saving data, or the browser can't do 3D. Otherwise the moving scene fades in over it.
   The scene itself, with the story and its timings, is in scene.js. */
const shop = document.getElementById('shop'), view = shop.querySelector('.shop-view'), caption = shop.querySelector('.shop-now'), button = shop.querySelector('.shop-pause');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;

async function play() {
  const { build, STEPS, START, END } = await import('./scene.js');
  const phone = innerWidth < 700, canvas = document.createElement('canvas');
  const scene = await build(canvas, { light: phone, base: 'kopitiam/' });
  const size = () => scene.size(view.clientWidth, view.clientHeight, Math.min(devicePixelRatio, 2));
  let frame = START, last = 0, seen = true, paused = false, running = false;
  const paint = () => { scene.draw(frame); const words = STEPS.find(s => frame < s[0])[1]; if (caption.textContent !== words) caption.textContent = words; };
  const moving = () => seen && !paused && !document.hidden;
  function tick(now) {
    if (!moving()) { running = false; return; }
    frame += Math.min(.1, (now - last) / 1000) * 30; last = now; if (frame > END) frame = START;
    paint(); requestAnimationFrame(tick);
  }
  const go = () => { if (!running && moving()) { running = true; last = performance.now(); requestAnimationFrame(tick); } };

  size(); paint(); view.append(canvas); shop.classList.add('is-live');
  new ResizeObserver(() => { size(); paint(); }).observe(view);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; go(); }).observe(view);   // rests while off screen
  document.addEventListener('visibilitychange', go);
  button.hidden = false;
  button.addEventListener('click', () => { paused = !paused; button.classList.toggle('is-paused', paused); button.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation'); go(); });
  go();
}
if (!still) play().catch(() => { /* no 3D here: the still picture stays */ });

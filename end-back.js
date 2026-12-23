/* At the very end of a tab, one more pull goes back to the labyrinth, to this tab's figure.
   It takes a new movement made at the bottom: arriving there on momentum does nothing. */
(function () {
  var n = document.currentScript.getAttribute('data-n'), NEED_TOUCH = 110, NEED_WHEEL = 500;
  var hint = document.createElement('div'), going = false, sum = 0, last = 0, armed = false, y0 = null;
  hint.textContent = 'back to the labyrinth';
  hint.setAttribute('aria-hidden', 'true');
  hint.style.cssText = 'position:fixed;left:0;right:0;bottom:max(84px,env(safe-area-inset-bottom));z-index:60;text-align:center;' +
    'pointer-events:none;opacity:0;transition:opacity .25s;color:#fff;mix-blend-mode:difference;font:400 13px/1 Inter,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase';
  document.body.appendChild(hint);
  function atEnd() { return innerHeight + scrollY >= document.documentElement.scrollHeight - 4; }
  function show(p) { hint.style.opacity = Math.max(0, Math.min(1, p)); }
  function go() {
    if (going) return;
    going = true; show(1);
    try { sessionStorage.setItem('backToLab', n); } catch (e) {}
    location.replace('../#labyrinth-' + n);
  }
  addEventListener('wheel', function (e) {
    var now = performance.now(), fresh = now - last > 250;
    last = now;
    if (e.ctrlKey || e.deltaY <= 0 || !atEnd()) { armed = false; sum = 0; show(0); return; }
    if (fresh) { if (!armed) sum = 0; armed = true; }
    if (!armed) return;
    sum += Math.min(e.deltaY * (e.deltaMode === 1 ? 32 : 1), 120);
    show(sum / NEED_WHEEL);
    clearTimeout(hint.t); hint.t = setTimeout(function () { sum = 0; show(0); }, 1200);
    if (sum >= NEED_WHEEL) go();
  }, { passive: true });
  addEventListener('touchstart', function (e) { y0 = e.touches.length === 1 && atEnd() ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', function (e) { if (y0 !== null) show((y0 - e.touches[0].clientY) / NEED_TOUCH); }, { passive: true });
  addEventListener('touchend', function (e) {
    if (y0 !== null && atEnd() && y0 - e.changedTouches[0].clientY >= NEED_TOUCH) go(); else show(0);
    y0 = null;
  }, { passive: true });
  addEventListener('touchcancel', function () { y0 = null; show(0); }, { passive: true });
  addEventListener('pageshow', function (e) { if (e.persisted) { going = false; sum = 0; armed = false; show(0); } });
})();

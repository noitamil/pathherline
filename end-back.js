/* At the very end of a tab, one more pull goes back to the labyrinth, to this tab's figure.
   It takes a new movement made at the bottom: arriving there on momentum does nothing. */
(function () {
  var n = document.currentScript.getAttribute('data-n'), NEED_TOUCH = 110, NEED_WHEEL = 500;
  var going = false, sum = 0, last = 0, armed = false, y0 = null, timer;
  // the way back is a black sheet drawn up from under the page: it follows the finger, then covers the screen
  var sheet = document.createElement('div'), hint = document.createElement('div');
  sheet.setAttribute('aria-hidden', 'true');
  sheet.style.cssText = 'position:fixed;left:0;right:0;top:100%;height:140vh;z-index:60;background:#000;pointer-events:none;' +
    'border-radius:22px 22px 0 0;box-shadow:0 -18px 40px rgba(0,0,0,.25);visibility:hidden;will-change:transform';
  hint.textContent = 'back to the labyrinth';
  hint.style.cssText = 'padding-top:34px;text-align:center;color:#F3F2EE;font:400 13px/1 Inter,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;transition:opacity .3s';
  sheet.appendChild(hint);
  document.body.appendChild(sheet);
  var EASE = 'cubic-bezier(.32,.72,0,1)';
  function lift(px, ms) {
    clearTimeout(sheet.t);
    sheet.style.transition = ms ? 'transform ' + ms + 'ms ' + EASE : 'none';
    if (px > 0) sheet.style.visibility = 'visible';
    else sheet.t = setTimeout(function () { sheet.style.visibility = 'hidden'; }, ms);
    sheet.style.transform = 'translateY(' + -px + 'px)';
  }
  // p: how much of the pull has been made, 0..1; the sheet rises with it, up to a third of the screen
  function show(p, ms) { lift(Math.max(0, Math.min(1, p)) * innerHeight * .32, ms === undefined ? (p > 0 ? 90 : 420) : ms); }
  function atEnd() { return innerHeight + scrollY >= document.documentElement.scrollHeight - 4; }
  function go() {
    if (going) return;
    going = true;
    try { sessionStorage.setItem('backToLab', n); sessionStorage.setItem('keepPlace', '1'); } catch (e) {}
    lift(innerHeight + 140, 620);                       // past the top, so the rounded corners leave the screen
    hint.style.opacity = 0;
    setTimeout(function () { location.replace('/'); }, 640);
  }
  addEventListener('wheel', function (e) {
    var now = performance.now(), fresh = now - last > 250;
    last = now;
    if (going) return;
    if (e.ctrlKey || e.deltaY <= 0 || !atEnd()) { armed = false; sum = 0; show(0); return; }
    if (fresh) { if (!armed) sum = 0; armed = true; }
    if (!armed) return;
    sum += Math.min(e.deltaY * (e.deltaMode === 1 ? 32 : 1), 120);
    show(sum / NEED_WHEEL);
    clearTimeout(timer); timer = setTimeout(function () { if (!going) { sum = 0; show(0); } }, 700);
    if (sum >= NEED_WHEEL) go();
  }, { passive: true });
  addEventListener('touchstart', function (e) { y0 = e.touches.length === 1 && atEnd() ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', function (e) { if (y0 !== null && !going) show((y0 - e.touches[0].clientY) / NEED_TOUCH, 0); }, { passive: true });
  addEventListener('touchend', function (e) {
    if (y0 !== null && atEnd() && y0 - e.changedTouches[0].clientY >= NEED_TOUCH) go(); else if (!going) show(0);
    y0 = null;
  }, { passive: true });
  addEventListener('touchcancel', function () { y0 = null; if (!going) show(0); }, { passive: true });
  addEventListener('pageshow', function (e) { if (e.persisted) { going = false; sum = 0; armed = false; hint.style.opacity = 1; show(0, 0); } });
})();

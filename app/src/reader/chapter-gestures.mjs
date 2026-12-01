// Native scrolling handles the chapter itself. Only a gesture begun at an edge may turn it.
export function watchChapterGestures(view, turn) {
  const renderer = view.renderer;
  const atEdge = dir => dir > 0 ? renderer.atSectionEnd : renderer.atSectionStart;
  const horizontal = () => renderer.scrollProp === 'scrollLeft'; // vertical-rl text
  let swipe = null;
  let wheel = null;

  const touchStart = e => {
    swipe = null;
    if (!renderer.scrolled || e.touches.length !== 1) return;
    const { screenX, screenY } = e.touches[0];
    swipe = { screenX, screenY, start: atEdge(-1), end: atEdge(1) };
  };
  const touchEnd = e => {
    const origin = swipe;
    swipe = null;
    if (!origin || !renderer.scrolled || !e.changedTouches.length || view.ownerDocument.defaultView.visualViewport?.scale > 1) return;
    const dx = origin.screenX - e.changedTouches[0].screenX;
    const dy = origin.screenY - e.changedTouches[0].screenY;
    const [along, across] = horizontal() ? [-dx, dy] : [dy, dx];
    if (Math.abs(along) < 60 || Math.abs(along) < Math.abs(across)) return;
    const dir = Math.sign(along);
    if ((dir > 0 ? origin.end : origin.start) && atEdge(dir)) turn(dir);
  };
  const onWheel = e => {
    if (!renderer.scrolled || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (sideways && !horizontal()) return;
    const dir = Math.sign(sideways ? -e.deltaX : e.deltaY);
    if (!dir) return;
    // Keep the burst across iframe loads. Momentum from one flick should never turn twice.
    const now = performance.now();
    if (!wheel || now - wheel.time > 200 || wheel.dir !== dir) {
      wheel = { dir, time: now, turned: atEdge(dir) };
      if (wheel.turned) turn(dir);
    }
    wheel.time = now;
    if (wheel.turned && e.cancelable) e.preventDefault();
  };
  const listen = target => {
    target.addEventListener('touchstart', touchStart, { passive: true });
    target.addEventListener('touchend', touchEnd, { passive: true });
    target.addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
    target.addEventListener('wheel', onWheel, { passive: false });
  };
  listen(view);
  view.addEventListener('load', e => {
    swipe = null;
    listen(e.detail.doc);
  });
}

// Moving around: drag, flick, pinch, double-tap, trackpad and mouse wheel.
// The camera is where the tree sits on screen: a point (x, y) moved by z times zoom.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const MAX = 2.2;

export class Camera {
  // host: box(z) the tree fills, minZoom(), draw(cam), tapped() on empty space, touched() when a gesture starts, frame(now) for other animation
  constructor(host) {
    this.host = host; this.x = 0; this.y = 0; this.z = 1; this.W = 390; this.H = 844;
    this.points = new Map(); this.trail = []; this.dragged = false;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
  }
  get at() { return { x: this.x, y: this.y, z: this.z }; }
  put(c) { this.x = c.x; this.y = c.y; this.z = c.z; }

  attach(view) {
    this.view = view;
    const on = [['pointerdown', this.down], ['pointermove', this.move], ['pointerup', this.up], ['pointercancel', this.up], ['wheel', this.wheel], ['gesturestart', (e) => e.preventDefault()],
      ['scroll', () => { view.scrollLeft = 0; view.scrollTop = 0; }]]; // focusing a card off screen must not scroll the page under the camera
    on.forEach(([k, f]) => view.addEventListener(k, f, { passive: false }));
    this.detach = () => { on.forEach(([k, f]) => view.removeEventListener(k, f)); this.stop(); this.points.clear(); this.view = null; };
  }

  /* ---------- travelling ---------- */
  to(c, ms = 0, ease = easeOut) {
    this.fling = null;
    if (!ms || this.still.matches) { this.trip = null; this.put(c); this.host.draw(); return; }
    this.trip = { a: this.at, b: c, t0: performance.now(), ms, ease }; this.run();
  }
  stop() { this.trip = null; this.fling = null; }
  run() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  tick = (now) => {
    this.raf = 0; let on = this.host.frame(now);
    if (this.trip) { if (this.travel(this.trip, now)) on = true; else this.trip = null; this.host.draw(); }
    if (this.fling) {
      const f = this.fling, dt = clamp(now - f.t, 1, 40); f.t = now; this.x += f.vx * dt; this.y += f.vy * dt;
      const l = this.limit(this.at, 0), out = Math.abs(l.x - this.x) + Math.abs(l.y - this.y) > 0.5, k = Math.exp(-dt / (out ? 70 : 325)); f.vx *= k; f.vy *= k;
      if (Math.hypot(f.vx, f.vy) > 0.02) on = true; else { this.fling = null; if (out) this.to(l, 260); }
      this.host.draw();
    }
    if (on) this.run();
  };
  travel(m, now) { // zoom changes evenly while the middle of the screen moves in a straight line
    const t = clamp((now - m.t0) / m.ms, 0, 1), e = m.ease(t), { a, b } = m, cx = this.W / 2, cy = this.H / 2, z = a.z * (b.z / a.z) ** e;
    if (t >= 1) { this.put(b); return false; }
    const k = Math.abs(Math.log(b.z / a.z)) > 0.02 ? (1 / a.z - 1 / z) / (1 / a.z - 1 / b.z) : e;
    const wx = (cx - a.x) / a.z + ((cx - b.x) / b.z - (cx - a.x) / a.z) * k, wy = (cy - a.y) / a.z + ((cy - b.y) / b.z - (cy - a.y) / a.z) * k;
    this.put({ z, x: cx - wx * z, y: cy - wy * z }); return true;
  }
  limit(c, give, b = this.host.box(c.z)) { // the middle of the screen stays over the tree; past that the drag goes heavy
    const cx = this.W / 2, cy = this.H / 2, k = (v, lo, hi) => (v < lo ? lo + (v - lo) * give : v > hi ? hi + (v - hi) * give : v);
    return { z: c.z, x: k(c.x, cx - b.x1 * c.z, cx - b.x0 * c.z), y: k(c.y, cy - b.y1 * c.z, cy - b.y0 * c.z) };
  }
  zoomAt(px, py, z, ms) { const z1 = clamp(z, this.host.minZoom(), MAX), k = z1 / this.z; this.to(this.limit({ z: z1, x: px - (px - this.x) * k, y: py - (py - this.y) * k }, 0), ms); }
  zoomBy(k) { this.zoomAt(this.W / 2, this.H / 2, this.z * k, 200); }

  /* ---------- fingers, mouse, trackpad ---------- */
  point(e) { const r = this.view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  down = (e) => {
    if (e.pointerType === 'mouse' && e.button > 1) return;
    const p = this.point(e), now = performance.now(), gliding = !!this.fling; this.stop(); this.points.set(e.pointerId, p);
    if (this.points.size === 1) {
      const empty = !e.target.closest('[data-node],button'), last = this.lastTap;
      this.g = { p0: p, cam: this.at, moved: gliding, slop: e.pointerType === 'mouse' ? 4 : 8, empty, twice: empty && last && now - last.t < 320 && Math.hypot(last.x - p.x, last.y - p.y) < 36 };
      this.trail = [{ ...p, t: now }]; this.dragged = gliding;
    } else if (this.points.size === 2) this.pinchFrom();
    this.host.touched();
  };
  pinchFrom() {
    const [a, b] = [...this.points.values()]; this.dragged = true; if (this.g) this.g.moved = true;
    this.pinch = { d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam: this.at };
  }
  move = (e) => {
    if (!this.points.has(e.pointerId)) return; e.preventDefault();
    const p = this.point(e); this.points.set(e.pointerId, p);
    if (this.points.size >= 2 && this.pinch) {
      const [a, b] = [...this.points.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, P = this.pinch, lo = this.host.minZoom(); let z = P.cam.z * Math.hypot(a.x - b.x, a.y - b.y) / P.d;
      if (z > MAX) z = MAX * (z / MAX) ** 0.3; if (z < lo) z = lo * (z / lo) ** 0.3;
      const wx = (P.m.x - P.cam.x) / P.cam.z, wy = (P.m.y - P.cam.y) / P.cam.z; this.put({ z, x: m.x - wx * z, y: m.y - wy * z }); this.pinchAt = m; this.host.draw(); return;
    }
    const g = this.g; if (!g) return; const dx = p.x - g.p0.x, dy = p.y - g.p0.y;
    if (!g.on) { // the drag starts where the finger is once it has clearly moved, so nothing jumps
      if (!g.moved && Math.hypot(dx, dy) < g.slop) return;
      g.moved = g.on = true; g.p0 = p; this.dragged = true; try { this.view.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.view.style.cursor = 'grabbing'; return;
    }
    if (g.twice) { const z = clamp(g.cam.z * Math.exp(dy * 0.008), this.host.minZoom(), MAX), k = z / g.cam.z; this.put({ z, x: g.p0.x - (g.p0.x - g.cam.x) * k, y: g.p0.y - (g.p0.y - g.cam.y) * k }); } // double-tap, hold and slide: one-thumb zoom
    else this.put(this.limit({ z: g.cam.z, x: g.cam.x + dx, y: g.cam.y + dy }, 0.35));
    const now = performance.now(); this.trail.push({ ...p, t: now }); while (this.trail.length > 2 && now - this.trail[0].t > 90) this.trail.shift(); this.host.draw();
  };
  up = (e) => {
    if (!this.points.delete(e.pointerId)) return; const p = this.point(e), now = performance.now();
    if (this.points.size === 1) { const q = [...this.points.values()][0]; this.pinch = null; this.g = { p0: q, cam: this.at, moved: true, on: true }; this.trail = [{ ...q, t: now }]; return; }
    if (this.points.size > 1) { this.pinchFrom(); return; }
    this.pinch = null; const g = this.g; this.g = null; this.view.style.cursor = ''; if (!g) return;
    const lo = this.host.minZoom(); if (this.z > MAX || this.z < lo) { const m = this.pinchAt || p; this.zoomAt(m.x, m.y, clamp(this.z, lo, MAX), 260); return; }
    if (!g.moved) {
      if (g.twice) { this.lastTap = null; this.zoomAt(p.x, p.y, this.z < 0.76 ? 1 : this.z < 1.3 ? 1.6 : lo / 0.75, 280); } else if (g.empty) { this.lastTap = { ...p, t: now }; if (e.type === 'pointerup') this.host.tapped(); }
      return;
    }
    const a = this.trail[0], b = this.trail[this.trail.length - 1], dt = b.t - a.t; let vx = 0, vy = 0;
    if (!g.twice && now - b.t <= 60 && dt > 8) { vx = clamp((b.x - a.x) / dt, -4, 4); vy = clamp((b.y - a.y) / dt, -4, 4); }
    if (this.still.matches) { this.to(this.limit(this.at, 0)); return; }
    this.fling = { vx, vy, t: now }; this.run();
  };
  wheel = (e) => {
    e.preventDefault(); this.stop(); this.host.touched(); const p = this.point(e), u = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) { this.zoomAt(p.x, p.y, this.z * Math.exp(-clamp(e.deltaY * u, -60, 60) * 0.01)); return; }
    const side = e.shiftKey && !e.deltaX, dx = (side ? e.deltaY : e.deltaX) * u, dy = (side ? 0 : e.deltaY) * u; this.put(this.limit({ z: this.z, x: this.x - dx, y: this.y - dy }, 0)); this.host.draw();
  };
}

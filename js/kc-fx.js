'use strict';
/* =====================================================================
   开窗 · 粒子
   · 小特效：爱心、星点、灰尘、敲门的波纹、关窗时散开的星尘
   · 氛围：屋里的浮尘 / 萤火，卡片里飘着的小光点
   · 星光瓶：按一份"配方"播放粒子（配方可以由 AI 写，但只是数据，不是代码）
   ===================================================================== */
function hexRgb(hex) {
  let h = String(hex || '#ffffff').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (hex, a) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; };

/* ---------- 各种形状怎么画（原点在粒子中心） ---------- */
const Shapes = {
  dot(c, p) {
    const s = p.s; const g = c.createRadialGradient(0, 0, 0, 0, 0, s);
    g.addColorStop(0, rgba(p.c, 1)); g.addColorStop(.35, rgba(p.c, .8)); g.addColorStop(1, rgba(p.c, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill();
  },
  star(c, p) {
    const s = p.s; c.fillStyle = rgba(p.c, 1); c.beginPath();
    c.moveTo(0, -s); c.quadraticCurveTo(0, 0, s, 0); c.quadraticCurveTo(0, 0, 0, s); c.quadraticCurveTo(0, 0, -s, 0); c.quadraticCurveTo(0, 0, 0, -s); c.fill();
  },
  spark(c, p) { Shapes.star(c, p); c.globalAlpha *= .5; Shapes.dot(c, { s: p.s * .9, c: p.c }); },
  heart(c, p) {
    const s = p.s / 16; c.fillStyle = rgba(p.c, 1); c.beginPath();
    c.moveTo(0, 5 * s); c.bezierCurveTo(-9 * s, -2 * s, -6 * s, -12 * s, 0, -6 * s); c.bezierCurveTo(6 * s, -12 * s, 9 * s, -2 * s, 0, 5 * s); c.fill();
  },
  petal(c, p) {
    const s = p.s; const g = c.createLinearGradient(-s, 0, s, 0); g.addColorStop(0, rgba(p.c, 1)); g.addColorStop(1, rgba('#ffffff', .9));
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, s, s * .55, 0, 0, 7); c.fill();
  },
  leaf(c, p) { const s = p.s; c.fillStyle = rgba(p.c, 1); c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * .8, s, 0); c.quadraticCurveTo(0, s * .8, -s, 0); c.fill(); },
  snow(c, p) {
    const s = p.s; const g = c.createRadialGradient(0, 0, 0, 0, 0, s);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.6, rgba(p.c, .8)); g.addColorStop(1, rgba(p.c, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill();
  },
  bubble(c, p) {
    const s = p.s; c.strokeStyle = rgba(p.c, .9); c.lineWidth = Math.max(1, s * .12); c.beginPath(); c.arc(0, 0, s, 0, 7); c.stroke();
    c.fillStyle = rgba(p.c, .12); c.fill(); c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(-s * .35, -s * .35, s * .22, 0, 7); c.fill();
  },
  drop(c, p) { const s = p.s; c.strokeStyle = rgba(p.c, .8); c.lineWidth = Math.max(1, s * .18); c.beginPath(); c.moveTo(0, -s); c.lineTo(0, s); c.stroke(); },
  glyph(c, p) { c.fillStyle = rgba(p.c, 1); c.font = `${Math.round(p.s * 2)}px "PingFang SC", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.g || '✦', 0, 0); },
  ring(c, p) { const k = p.age / p.life; c.strokeStyle = rgba(p.c, 1 - k); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, p.s * (0.3 + k * 1.6), 0, 7); c.stroke(); }
};

/* ---------- 星光瓶的配方：检查和修正（不管是谁写的，都只能在这个范围里） ---------- */
const FX_SHAPES = ['dot', 'star', 'spark', 'heart', 'petal', 'leaf', 'snow', 'bubble', 'drop', 'glyph'];
const FX_EMITS = ['top', 'bottom', 'left', 'right', 'center', 'everywhere'];
const FX_MOTIONS = ['fall', 'rise', 'drift', 'swirl', 'burst', 'orbit', 'twinkle'];
function sanitizeRecipe(raw) {
  let o = raw; if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = {}; } }
  if (!o || typeof o !== 'object') o = {};
  const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : (isFinite(+v) ? +v : d);
  const hex = c => (typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim())) ? c.trim() : null;
  const pair = (v, d, lo, hi) => { const a = Array.isArray(v) ? v : [v, v]; let x = clamp(num(a[0], d[0]), lo, hi), y = clamp(num(a[1], d[1]), lo, hi); if (y < x) [x, y] = [y, x]; return [x, y]; };
  const layers = (Array.isArray(o.layers) ? o.layers : []).slice(0, 4).map(l => {
    l = l || {};
    const colors = (Array.isArray(l.colors) ? l.colors : [l.color]).map(hex).filter(Boolean).slice(0, 4);
    return {
      shape: FX_SHAPES.includes(l.shape) ? l.shape : 'dot',
      glyph: typeof l.glyph === 'string' && l.glyph.trim() ? [...l.glyph.trim()].slice(0, 2).join('') : '✦',
      colors: colors.length ? colors : ['#FFE9A8'],
      count: Math.round(clamp(num(l.count, 40), 1, 160)),
      size: pair(l.size, [3, 8], 1, 40),
      emit: FX_EMITS.includes(l.emit) ? l.emit : 'everywhere',
      motion: FX_MOTIONS.includes(l.motion) ? l.motion : 'drift',
      speed: pair(l.speed, [20, 60], 0, 300),
      spin: clamp(num(l.spin, 0), -6, 6), wind: clamp(num(l.wind, 0), -1, 1), gravity: clamp(num(l.gravity, 0), -1, 1),
      glow: clamp(num(l.glow, .5), 0, 1), sway: clamp(num(l.sway, .3), 0, 1)
    };
  });
  return {
    name: String(o.name || '一瓶心情').slice(0, 12), caption: String(o.caption || '').slice(0, 40),
    duration: clamp(num(o.duration, 8), 3, 15), tint: hex(o.tint),
    layers: layers.length ? layers : sanitizeRecipe(FX_PRESETS['星星雨']).layers
  };
}
const FX_PRESETS = {
  '星星雨': { name: '星星雨', caption: '想你的时候，星星一颗一颗落下来', duration: 9, tint: '#2a2f6b',
    layers: [{ shape: 'star', colors: ['#FFF3B0', '#FFFFFF', '#FFD6F0'], count: 70, size: [3, 8], emit: 'top', motion: 'fall', speed: [40, 90], spin: 1.5, wind: .2, glow: .8 },
             { shape: 'dot', colors: ['#FFE9A8'], count: 40, size: [2, 5], emit: 'everywhere', motion: 'twinkle', speed: [0, 0], glow: 1 }] },
  '萤火': { name: '萤火', caption: '一屋子小小的光，陪你到很晚', duration: 10,
    layers: [{ shape: 'dot', colors: ['#FFF1A0', '#E6FF9E', '#FFE2A8'], count: 45, size: [3, 7], emit: 'everywhere', motion: 'drift', speed: [8, 25], glow: 1, sway: .8 }] },
  '初雪': { name: '初雪', caption: '你那边下雪了吗', duration: 10, tint: '#c9d8ee',
    layers: [{ shape: 'snow', colors: ['#FFFFFF', '#E8F1FF'], count: 120, size: [2, 6], emit: 'top', motion: 'fall', speed: [20, 50], wind: .15, sway: .9 }] },
  '樱花': { name: '樱花', caption: '春天替我去看你了', duration: 9,
    layers: [{ shape: 'petal', colors: ['#FFC4D6', '#FFE0EA', '#FFB0C8'], count: 80, size: [4, 9], emit: 'top', motion: 'fall', speed: [30, 70], spin: 2.5, wind: .45, sway: .8 }] },
  '泡泡': { name: '泡泡', caption: '把今天的小开心吹给你', duration: 8,
    layers: [{ shape: 'bubble', colors: ['#BFE3FF', '#E7D6FF', '#FFFFFF'], count: 40, size: [6, 16], emit: 'bottom', motion: 'rise', speed: [25, 60], sway: .9 }] },
  '心动': { name: '心动', caption: '咚咚咚，是我的心跳', duration: 7,
    layers: [{ shape: 'heart', colors: ['#FF8FA8', '#FFB3C4', '#FF6F91'], count: 60, size: [8, 16], emit: 'center', motion: 'burst', speed: [80, 200], spin: .8, gravity: .25 },
             { shape: 'spark', colors: ['#FFFFFF', '#FFE0EA'], count: 30, size: [2, 5], emit: 'center', motion: 'burst', speed: [60, 160] }] },
  '小雨': { name: '小雨', caption: '下雨天，适合想念一个人', duration: 9, tint: '#5b6b8a',
    layers: [{ shape: 'drop', colors: ['#CFE3FF', '#FFFFFF'], count: 140, size: [5, 10], emit: 'top', motion: 'fall', speed: [180, 280], wind: -.1 }] },
  '晚霞': { name: '晚霞', caption: '今天的晚霞，分你一半', duration: 9, tint: '#ffb38a',
    layers: [{ shape: 'dot', colors: ['#FFD3A8', '#FFB3C4', '#FFE9A8'], count: 50, size: [4, 10], emit: 'bottom', motion: 'rise', speed: [15, 40], glow: 1, sway: .5 }] }
};
function presetFor(text) {
  const t = String(text || '');
  const map = [['雪', '初雪'], ['樱', '樱花'], ['花', '樱花'], ['萤', '萤火'], ['光', '萤火'], ['泡', '泡泡'], ['心', '心动'], ['爱', '心动'], ['雨', '小雨'], ['霞', '晚霞'], ['夕', '晚霞'], ['星', '星星雨']];
  for (const [k, v] of map) if (t.includes(k)) return v;
  return pick(Object.keys(FX_PRESETS));
}

/* ---------- 粒子引擎：一块画布 + 自己的动画循环 ---------- */
class FX {
  constructor(canvas, win, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.win = win || window; this.ps = []; this.emitters = [];
    this.ambient = opts.ambient || null; this.ambRect = null; this.tint = null; this.alive = true; this.last = performance.now();
    this.resize();
    try { this.ro = new (this.win.ResizeObserver || ResizeObserver)(() => this.resize()); this.ro.observe(canvas); } catch (e) {}
    const loop = now => { if (!this.alive) return; this.frame(now); this.win.requestAnimationFrame(loop); };
    this.win.requestAnimationFrame(loop);
  }
  resize() {
    // 用排版尺寸（不受缩放动画影响）
    const r = this.cv.getBoundingClientRect(), d = this.win.devicePixelRatio || 1;
    this.W = Math.max(1, this.cv.clientWidth || r.width); this.H = Math.max(1, this.cv.clientHeight || r.height); this.dpr = d;
    this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
  }
  destroy() { this.alive = false; try { this.ro.disconnect(); } catch (e) {} }
  add(o) {
    const p = Object.assign({ x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, drag: 0, age: 0, life: 1.5, s: 4, c: '#ffffff', shape: 'dot', rot: 0, spin: 0, a: 1, tw: 0, ph: Math.random() * 6, sway: 0, glow: 0 }, o);
    this.ps.push(p); if (this.ps.length > 900) this.ps.splice(0, this.ps.length - 900); return p;
  }
  // 百分比坐标 → 像素
  pt(xp, yp) { return [xp / 100 * this.W, yp / 100 * this.H]; }

  /* ---- 小特效 ---- */
  hearts(x, y, n = 5) { for (let i = 0; i < n; i++) this.add({ x: x + rand(-12, 12), y, vx: rand(-25, 25), vy: rand(-70, -40), ay: -10, life: rand(1.2, 1.8), s: rand(9, 15), c: pick(['#FF8FA8', '#FFB3C4', '#FF7A9C']), shape: 'heart', spin: rand(-.6, .6) }); }
  sparks(x, y, n = 10, color) { for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(30, 120); this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.2, life: rand(.8, 1.4), s: rand(3, 7), c: color || pick(['#FFE9A8', '#FFFFFF', '#E6D6FF']), shape: 'spark', spin: rand(-3, 3) }); } }
  puffs(x, y, n = 7) { for (let i = 0; i < n; i++) this.add({ x: x + rand(-10, 10), y, vx: rand(-40, 40), vy: rand(-30, -5), drag: 2.5, life: rand(.6, 1), s: rand(5, 10), c: '#FFFFFF', shape: 'dot', a: .9 }); }
  ripple(x, y, color = '#C9B8AE') { for (let i = 0; i < 3; i++) this.add({ x, y, life: 1, s: 18 + i * 6, c: color, shape: 'ring', age: -i * .12 }); }
  trail(x, y, color) { this.add({ x: x + rand(-6, 6), y: y + rand(-6, 6), vy: rand(-12, -4), life: rand(.8, 1.3), s: rand(2, 4), c: color || '#FFE9A8', shape: 'spark' }); }
  // 关窗：整扇窗散成星尘；开窗：星尘聚回来
  stardust(rect, gather = false) {
    for (let i = 0; i < 220; i++) {
      const x = rand(rect.x, rect.x + rect.w), y = rand(rect.y, rect.y + rect.h);
      const c = pick(['#FFE9A8', '#FFFFFF', '#E6D6FF', '#FFD6E6', '#CFE3FF']);
      if (!gather) this.add({ x, y, vx: rand(-20, 20), vy: rand(-90, -20), ay: -20, drag: .4, life: rand(1, 2.2), s: rand(1.5, 4), c, shape: Math.random() < .3 ? 'spark' : 'dot', tw: 6 });
      else {
        const sx = x + rand(-120, 120), sy = y + rand(-80, 80), life = rand(.9, 1.4);
        this.add({ x: sx, y: sy, vx: (x - sx) / life, vy: (y - sy) / life, life, s: rand(1.5, 4), c, shape: 'dot' });
      }
    }
  }

  /* ---- 星光瓶 ---- */
  play(recipe, area) {
    const r = sanitizeRecipe(recipe), now = performance.now(), dur = r.duration * 1000;
    this.area = area || null;
    this.tint = r.tint ? { c: r.tint, start: now, end: now + dur } : null;
    r.layers.forEach(l => {
      const avgLife = l.motion === 'twinkle' ? r.duration : l.motion === 'burst' ? 2.2 : clamp(((this.area ? this.area.h : this.H) + 40) / Math.max(10, (l.speed[0] + l.speed[1]) / 2), 2, 9);
      const em = { l, start: now, end: now + dur - (l.motion === 'twinkle' || l.motion === 'burst' ? 0 : avgLife * 400), avgLife, acc: 0, rate: l.count / avgLife, once: l.motion === 'burst' || l.motion === 'twinkle' || l.motion === 'orbit' };
      if (em.once) for (let i = 0; i < l.count; i++) this.spawnFrom(em, i);
      else this.emitters.push(em);
    });
    return sleep(dur + 900);
  }
  spawnFrom(em, i = 0) {
    const A = this.area || { x: 0, y: 0, w: this.W, h: this.H };   // 星光只在窗洞里飘，不染到窗外
    const l = em.l, W = A.w, H = A.h, sp = rand(l.speed[0], l.speed[1]), s = rand(l.size[0], l.size[1]), c = pick(l.colors);
    let x, y; switch (l.emit) {
      case 'top': x = rand(0, W); y = -12; break; case 'bottom': x = rand(0, W); y = H + 12; break;
      case 'left': x = -12; y = rand(0, H); break; case 'right': x = W + 12; y = rand(0, H); break;
      case 'center': x = W / 2 + rand(-W * .04, W * .04); y = H / 2 + rand(-H * .04, H * .04); break;
      default: x = rand(0, W); y = rand(0, H);
    }
    const p = { x, y, s, c, shape: l.shape, g: l.glyph, spin: l.spin * rand(.5, 1.5), glow: l.glow, sway: l.sway, life: em.avgLife * rand(.8, 1.2) };
    const wind = l.wind * 80, grav = l.gravity * 120;
    switch (l.motion) {
      case 'fall': p.vx = wind + rand(-.15, .15) * sp; p.vy = sp; p.ay = grav; break;
      case 'rise': p.vx = wind + rand(-.15, .15) * sp; p.vy = -sp; p.ay = grav; if (l.emit === 'everywhere') p.y = rand(H * .3, H); break;
      case 'drift': { const a = rand(0, 6.28); p.vx = Math.cos(a) * sp * .4 + wind; p.vy = Math.sin(a) * sp * .4 + grav * .2; p.wander = 1; break; }
      case 'burst': { const a = rand(0, 6.28); p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.drag = 1.4; p.ay = grav; p.life = rand(1.4, 2.6); break; }
      case 'swirl': case 'orbit': {
        p.cx = W / 2; p.cy = H / 2; p.ang = rand(0, 6.28); p.rad = l.motion === 'orbit' ? rand(.18, .42) * Math.min(W, H) : rand(.05, .2) * Math.min(W, H);
        p.om = (sp / 100) * (Math.random() < .5 ? 1 : 1) * rand(.6, 1.2); p.grow = l.motion === 'swirl' ? rand(15, 40) : 0;
        if (l.motion === 'orbit') p.life = em.avgLife; break;
      }
      case 'twinkle': p.vx = 0; p.vy = 0; p.tw = rand(2, 5); p.life = em.avgLife * rand(.85, 1); break;
    }
    p.x += A.x; p.y += A.y; if (p.cx != null) { p.cx += A.x; p.cy += A.y; }
    this.add(p);
  }

  /* ---- 每一帧 ---- */
  frame(now) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; const t = now / 1000;
    const c = this.ctx;
    if (!this.ps.length && !this.emitters.length && !this.tint && !(this.ambient && this.ambRect)) {   // 没有东西要画：歇着
      if (!this.idle) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height); this.idle = true; }
      return;
    }
    this.idle = false;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.W, this.H);
    // 星光瓶的底色
    if (this.tint) {
      const k = (now - this.tint.start) / (this.tint.end - this.tint.start);
      if (k >= 1.1) this.tint = null;
      else { const a = .16 * Math.min(1, Math.min(k * 4, (1.1 - k) * 3)); c.fillStyle = rgba(this.tint.c, Math.max(0, a)); const A = this.area || { x: 0, y: 0, w: this.W, h: this.H }; c.fillRect(A.x, A.y, A.w, A.h); }
    }
    // 连续发射
    this.emitters = this.emitters.filter(em => {
      if (now > em.end) return false;
      em.acc += em.rate * dt; while (em.acc >= 1) { em.acc -= 1; this.spawnFrom(em); }
      return true;
    });
    // 氛围
    if (this.ambient && this.ambRect) this.ambientTick(dt);
    // 更新并绘制
    const out = [];
    for (const p of this.ps) {
      p.age += dt; if (p.age > p.life) continue; out.push(p);
      if (p.age < 0) continue;
      if (p.cx != null) { p.ang += p.om * dt; p.rad += (p.grow || 0) * dt; p.x = p.cx + Math.cos(p.ang) * p.rad; p.y = p.cy + Math.sin(p.ang) * p.rad * .6; }
      else {
        if (p.wander) { p.vx += rand(-20, 20) * dt; p.vy += rand(-20, 20) * dt; }
        p.vx += p.ax * dt; p.vy += p.ay * dt; if (p.drag) { const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f; }
        p.x += p.vx * dt + (p.sway ? Math.sin(t * 2 + p.ph) * p.sway * 18 * dt : 0); p.y += p.vy * dt;
      }
      p.rot += p.spin * dt;
      const k = p.age / p.life; let a = p.a * Math.min(1, k / .12) * Math.min(1, (1 - k) / .3);
      if (p.tw) a *= .45 + .55 * Math.abs(Math.sin(t * p.tw + p.ph));
      if (a <= 0.01) continue;
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = a;
      if (p.glow > .3 && p.shape !== 'dot' && p.shape !== 'ring') { c.save(); c.globalAlpha = a * p.glow * .5; Shapes.dot(c, { s: p.s * 2.2, c: p.c }); c.restore(); }
      (Shapes[p.shape] || Shapes.dot)(c, p); c.restore();
    }
    this.ps = out;
  }
  ambientTick(dt) {
    const r = this.ambRect, kind = this.ambient;
    const want = kind === 'fireflies' ? 14 : kind === 'card' ? 18 : kind === 'home' ? 26 : 12;
    const have = this.ps.filter(p => p.amb).length;
    if (have < want && Math.random() < dt * 6) {
      const p = { amb: 1, x: rand(r.x, r.x + r.w), y: rand(r.y + r.h * .1, r.y + r.h), life: rand(6, 11), wander: 1 };
      if (kind === 'fireflies') Object.assign(p, { s: rand(2.5, 4.5), c: pick(['#FFF1A0', '#FFE6A0', '#F3FFB0']), shape: 'dot', vx: rand(-6, 6), vy: rand(-8, -2), tw: rand(1.5, 3) });
      else if (kind === 'card') Object.assign(p, { s: rand(2, 4.5), c: pick(['#E6D6FF', '#FFE0EA', '#FFF1C4', '#D6ECFF']), shape: Math.random() < .35 ? 'spark' : 'dot', vx: rand(-4, 4), vy: rand(-10, -3), tw: rand(1, 2.5) });
      else if (kind === 'home') Object.assign(p, { s: rand(3, 9), c: pick(['#FFFFFF', '#E6D6FF', '#FFE0EA', '#D6ECFF']), shape: 'dot', vx: rand(-5, 5), vy: rand(-8, -2), a: .7 });
      else Object.assign(p, { s: rand(1.2, 2.6), c: '#FFFFFF', shape: 'dot', vx: rand(-4, 4), vy: rand(-5, -1), a: .8 });
      this.add(p);
    }
  }
  setAmbient(kind, rect) { this.ambient = kind; this.ambRect = rect; if (!kind) this.ps = this.ps.filter(p => !p.amb); }
}

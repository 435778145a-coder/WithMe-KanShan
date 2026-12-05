'use strict';
/* =====================================================================
   开窗 · 一扇窗
   · 窗里是我们俩共用的一间房：左边一半是我的（按我的时间亮灯），右边一半是 TA 的
   · 看山住在中间：谁醒着、谁在窗前，它就慢慢走到谁那边；TA 睡了，它就守在 TA 那边
   · 两扇门上各挂一块门牌（左边是我，右边是 TA）；关着门时点门牌是设置
   · 转动把手，门后可以是：我们的房间 / 小书房 / 屋顶天台 / 我们的星空
   这扇窗可能挂在：桌面版窗口 / 浏览器的桌面浮窗 / 网页里的小窗 / 主页上的预览
   ===================================================================== */
const DESTS = {
  room: { c: '#F2A65A', name: '我们的房间' },
  study: { c: '#7DBF83', name: '小书房' },
  roof: { c: '#EE8FB0', name: '屋顶天台' },
  sky: { c: '#B497E8', name: '我们的星空' }
};

/* ---------- 星空：每一封信都是一颗星 ---------- */
class Sky {
  constructor(canvas, win, scene) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.win = win; this.scene = scene;
    this.stars = []; this.on = false; this.hover = null; this.shoot = null; this.W = 0; this.H = 0;
    this.dust = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random() * .8, s: rand(.4, 1.3), ph: rand(0, 6), sp: rand(.4, 1.8) }));
    this.tip = scene.root.querySelector('.kc-sky-tip');
    canvas.addEventListener('mousemove', e => { const s = this.at(e); if (s !== this.hover) { this.hover = s; this.label(); } canvas.style.cursor = s ? 'pointer' : 'default'; });
    canvas.addEventListener('mouseleave', () => { this.hover = null; this.label(); });
    canvas.addEventListener('click', e => { const s = this.at(e); if (s) { e.stopPropagation(); Mail.open(scene, s.item.id); } });
  }
  hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
  setItems(items) {
    const list = items.filter(m => m.type === 'letter' || m.type === 'jar').slice(-140);
    const old = new Map(this.stars.map(s => [s.item.id, s]));
    this.stars = list.map(m => {
      const a = this.hash(m.id + '·x'), b = this.hash(m.id + '·y');
      const c = m.type === 'jar' ? '#FFC4DA' : m.dir === 'out' ? '#FFD9A8' : '#C6DCFF';
      const born = old.has(m.id) ? old.get(m.id).born : (this.on ? performance.now() : 0);
      return { item: m, x: .07 + a * .86, y: .08 + b * .6, r: m.type === 'jar' ? 2.5 : 1.7 + Math.min(1.5, String(m.text || '').length / 90), c, ph: a * 6.28, born };
    });
    if (this.stars.length) {
      clearTimeout(this.tipT);
      if (this.tip) this.tip.classList.remove('show');
    } else {
      this.label(this.scene && this.scene.dest === 'sky' && this.scene.isOpen);
    }
  }
  start() { if (this.on) return; this.on = true; if (!this.stars.length && this.scene && this.scene.dest === 'sky' && this.scene.isOpen) this.allowTip(1800); const loop = t => { if (!this.on) return; this.draw(t); this.win.requestAnimationFrame(loop); }; this.win.requestAnimationFrame(loop); }
  stop() { this.on = false; }
  hello() { // 第一次来星空：星星一颗颗亮起来
    const now = performance.now(); this.stars.forEach((s, i) => { s.born = now + i * 90; });
  }
  at(e) {
    const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 196;
    for (const s of this.stars) { const dx = s.x * this.W - x, dy = s.y * this.H - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = s; } }
    return best;
  }
  allowTip(afterMs = 1800) {
    clearTimeout(this.tipT);
    if (!this.tip) return;
    this.tip.classList.remove('show');
    if (this.stars.length) return;
    this.tipT = setTimeout(() => {
      if (!this.stars.length && this.scene && this.scene.dest === 'sky' && this.scene.isOpen && !this.hover) {
        this.label(true);
      }
    }, afterMs);
  }
  label(forceShow = false) {
    const t = this.tip; if (!t) return;
    if (this.stars.length && !this.hover) {
      t.classList.remove('show');
      return;
    }
    const pn = Sync.partnerName();
    if (this.hover) {
      const m = this.hover.item, who = m.dir === 'in' ? `${m.nick || pn} 写给你` : `你写给 ${m.nick || pn}`;
      const what = m.type === 'jar' ? `一瓶「${(m.recipe && m.recipe.name) || '星光'}」` : `「${[...String(m.text || '')].slice(0, 12).join('')}${[...String(m.text || '')].length > 12 ? '…' : ''}」`;
      t.textContent = `${fmtTime(m.ts)} · ${who}${what}`;
      t.classList.add('show');
    } else {
      t.textContent = '还没有信，写下第一封就会点亮第一颗星';
      if (forceShow) t.classList.add('show');
    }
  }
  draw(now) {
    const cv = this.cv, d = this.win.devicePixelRatio || 1, W = cv.clientWidth || 1, H = cv.clientHeight || 1;
    if (W !== this.W || H !== this.H || cv.width !== Math.round(W * d)) { this.W = W; this.H = H; cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const c = this.ctx, t = now / 1000; c.setTransform(d, 0, 0, d, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#131a3e'); g.addColorStop(.62, '#2d2b60'); g.addColorStop(1, '#5d4b80');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const m = c.createRadialGradient(W * .72, H * .22, 0, W * .72, H * .22, W * .65); m.addColorStop(0, 'rgba(185,160,255,.20)'); m.addColorStop(1, 'rgba(185,160,255,0)');
    c.fillStyle = m; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    for (const s of this.dust) { c.globalAlpha = .25 + .3 * (1 + Math.sin(t * s.sp + s.ph)) / 2; c.beginPath(); c.arc(s.x * W, s.y * H, s.s, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    // 偶尔划过一颗流星
    if (!this.shoot && Math.random() < .004) this.shoot = { x: rand(.2, .9) * W, y: rand(.05, .3) * H, t: 0 };
    if (this.shoot) {
      const s = this.shoot; s.t += 1 / 60; const k = s.t / .9, x = s.x - k * W * .3, y = s.y + k * H * .18;
      const lg = c.createLinearGradient(x, y, x + 40, y - 24); lg.addColorStop(0, 'rgba(255,255,255,.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = lg; c.lineWidth = 1.4; c.globalAlpha = Math.max(0, 1 - k); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 40, y - 24); c.stroke(); c.globalAlpha = 1;
      if (k >= 1) this.shoot = null;
    }
    // 远山
    c.fillStyle = '#211d43'; c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * .87); c.quadraticCurveTo(W * .22, H * .78, W * .48, H * .87); c.quadraticCurveTo(W * .74, H * .95, W, H * .83); c.lineTo(W, H); c.fill();
    // 星座连线：按时间把同一个人写的信连起来
    for (const dir of ['out', 'in']) {
      const ss = this.stars.filter(s => s.item.dir === dir && now >= s.born); if (ss.length < 2) continue;
      c.strokeStyle = dir === 'out' ? 'rgba(255,217,168,.2)' : 'rgba(198,220,255,.2)'; c.lineWidth = 1; c.setLineDash([2, 4]); c.beginPath();
      ss.forEach((s, i) => { const x = s.x * W, y = s.y * H; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.setLineDash([]);
    }
    for (const s of this.stars) {
      const age = (now - s.born) / 1000; if (age < 0) continue;
      const fade = Math.min(1, age / .8), x = s.x * W, y = s.y * H, tw = .72 + .28 * Math.sin(t * 1.5 + s.ph);
      const isNew = s.item.dir === 'in' && !s.item.read, r = s.r * (this.hover === s ? 1.9 : 1) * (isNew ? 1 + .35 * Math.sin(t * 4) : 1);
      c.globalAlpha = fade;
      const gl = c.createRadialGradient(x, y, 0, x, y, r * 5.5); gl.addColorStop(0, rgba(s.c, .55 * tw)); gl.addColorStop(1, rgba(s.c, 0));
      c.fillStyle = gl; c.beginPath(); c.arc(x, y, r * 5.5, 0, 7); c.fill();
      c.strokeStyle = rgba(s.c, .75 * tw); c.lineWidth = .8; c.beginPath(); c.moveTo(x - r * 3.2, y); c.lineTo(x + r * 3.2, y); c.moveTo(x, y - r * 3.2); c.lineTo(x, y + r * 3.2); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r * .8, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }
}

/* ---------- 一扇窗 ---------- */
class Scene {
  constructor(host, win, opts = {}) {
    this.win = win || window; this.doc = host.ownerDocument; this.preview = !!opts.preview; this.alive = true;
    const tpl = document.getElementById('tpl-scene');
    this.root = this.doc.importNode(tpl.content.firstElementChild, true);
    host.appendChild(this.root);
    const q = s => this.root.querySelector(s); this.$ = q;
    this.stage = q('.kc-stage'); this.room = q('.kc-room'); this.tag = q('.kc-place-tag');
    this.places = { room: q('.kc-place.room'), study: q('.kc-place.study'), roof: q('.kc-place.roof'), sky: q('.kc-place.sky') };
    this.halves = { me: q('.kc-place.room .kc-half.me'), ta: q('.kc-place.room .kc-half.ta') };
    this.roofHalves = { me: q('.kc-place.roof .kc-half.me'), ta: q('.kc-place.roof .kc-half.ta') };
    this.spots = { letters: q('.kc-spot.letters'), jar: q('.kc-spot.jar'), screen: q('.kc-spot.screen'), books: q('.kc-spot.books'), diary: q('.kc-spot.diary'), clock: q('.kc-spot.clock') };
    this.gift = q('.kc-gift'); this.giftId = ''; this.giftHold = 0;
    this.focusEls = { me: q('.kc-focus.me'), ta: q('.kc-focus.ta') }; this.ring = q('.kc-spot.clock .ring');
    this.plank = q('.kc-plank');
    this.actor = q('.kc-actor'); this.img = q('.kc-actor img'); this.bubbleEl = q('.kc-bubble'); this.bulbEl = q('.kc-bulb');
    this.thinkEl = q('.kc-think'); this.askEl = q('.kc-ask');
    this.doors = q('.kc-doors'); this.leaves = { l: q('.kc-leaf.l'), r: q('.kc-leaf.r') };
    this.plates = { me: q('.kc-plate.me'), ta: q('.kc-plate.ta') }; this.knobs = [...this.root.querySelectorAll('.kc-knob')];
    this.dial = q('.kc-dial'); this.statusEl = q('.kc-status'); this.captionEl = q('.kc-caption'); this.tipEl = q('.kc-tip');
    this.fx = new FX(q('.kc-fx'), this.win);
    this.sky = new Sky(q('.kc-place.sky canvas'), this.win, this);

    const P = this.places;
    P.study.querySelector('.day').src = abs('assets/scenes/study-day.jpg'); P.study.querySelector('.night').src = abs('assets/scenes/study-night.jpg');
    Object.values(this.roofHalves).forEach(h => ['day', 'dusk', 'night'].forEach(t => { h.querySelector('.' + t).src = abs(`assets/scenes/roof-${t}.jpg`); }));
    this.place(this.spots.screen, CONFIG.study.screen); this.place(this.spots.books, CONFIG.study.books); this.place(this.spots.clock, CONFIG.study.clock); this.place(this.spots.diary, CONFIG.roof.diary);

    this.dest = 'room'; this.isOpen = false; this.pos = 'mid'; this.dozing = false; this.anim = '';
    this.busyUntil = 0; this.nextAct = 0; this.pending = 0; this.chain = Promise.resolve();
    this.cardState = null; this.hovering = false; this.flashUntil = 0; this.corner = false; this.lastTouch = Date.now();
    this.styleKey = ''; this.timeKey = '';
    this.setStyles('cozy', 'cream'); this.setAnim('idle'); this.setKnob('room'); this.moveTo('mid', false);
    if (this.preview) { this.root.classList.add('preview'); this.root.querySelectorAll('.kc-light, .kc-think, .kc-ask, .kc-dial, .kc-bulb').forEach(e => e.remove()); this.bulbEl = null; }
    else this.wire();
    this.onResize = () => this.ambient(); this.win.addEventListener('resize', this.onResize);
  }

  /* ---------- 事件 ---------- */
  wire() {
    const on = (el, ev, fn, o) => el && el.addEventListener(ev, fn, o), stop = fn => e => { e.stopPropagation(); fn(e); };
    on(this.stage, 'mouseenter', () => this.setHovering(true));
    on(this.root, 'mouseleave', () => this.pointerGone());
    on(this.root, 'mouseover', e => {
      const h = e.target.closest ? e.target.closest('[data-hov]') : null;
      // 门牌、把手在门上：鼠标在它们上面时，门本身不算"悬停"
      const inner = h && h.parentElement && h.parentElement.closest('[data-hov]') && h.classList.contains('kc-leaf') ? null : h;
      if (inner !== this.hovEl) this.setHov(inner);
      if (!this.hovering && e.target.closest && e.target.closest('.kc-stage')) this.setHovering(true);
    });
    on(this.root, 'mousemove', e => this.parallax(e));
    on(this.root, 'pointerdown', () => { this.lastTouch = Date.now(); App.touch(); });
    on(this.root, 'pointermove', () => { this.lastTouch = Date.now(); });
    Object.entries(this.leaves).forEach(([k, el]) => on(el, 'click', stop(() => App.onDoorClick(this, k))));
    Object.entries(this.plates).forEach(([k, el]) => on(el, 'click', stop(() => { if (this.busy()) return; if (!this.isOpen) App.openPlate(this, k); else App.onDoorClick(this, k === 'me' ? 'l' : 'r'); })));
    this.knobs.forEach(k => { on(k, 'mouseenter', () => this.showDial(true)); on(k, 'mouseleave', () => this.showDial(false, 800)); on(k, 'click', stop(() => this.showDial(true))); });
    on(this.dial, 'mouseenter', () => this.showDial(true)); on(this.dial, 'mouseleave', () => this.showDial(false, 500));
    this.dial.querySelectorAll('.kc-gem').forEach(g => on(g, 'click', stop(() => { this.showDial(false); App.onGem(this, g.dataset.dest); })));
    on(this.actor, 'click', stop(() => App.onKanshanClick(this)));
    on(this.bulbEl, 'click', stop(() => App.onBulb(this)));
    on(this.thinkEl, 'click', stop(() => this.openAsk()));
    const input = this.askEl.querySelector('input');
    on(this.askEl, 'click', e => e.stopPropagation());
    on(this.askEl.querySelector('.go'), 'click', () => this.submitAsk());
    on(input, 'keydown', e => { if (e.key === 'Enter' && !e.isComposing) this.submitAsk(); if (e.key === 'Escape') this.closeAsk(); });
    this.askEl.querySelectorAll('.chips button').forEach(b => on(b, 'click', () => { input.value = b.textContent; this.submitAsk(); }));
    on(this.spots.letters, 'click', stop(() => Mail.openBox(this)));
    on(this.spots.jar, 'click', stop(() => Mail.openJar(this)));
    on(this.spots.screen, 'click', stop(() => App.onGem(this, 'sky')));
    on(this.spots.books, 'click', stop(() => Know.openShelf(this)));
    on(this.spots.diary, 'click', stop(() => Diary.open(this)));
    on(this.spots.clock, 'click', stop(() => Focus.open(this)));
    on(this.focusEls.me, 'click', stop(() => Focus.open(this)));
    on(this.focusEls.ta, 'click', stop(() => Focus.open(this)));
    on(this.gift, 'click', stop(() => { if (this.giftId) Mail.open(this, this.giftId); }));
    on(this.room, 'click', e => {
      this.closeAsk(); if (!this.isOpen || this.dest !== 'room') return;
      const r = this.room.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
      App.onRoomClick(this, fx < .42 ? 'me' : fx > .58 ? 'ta' : 'mid', { x: e.clientX - this.root.getBoundingClientRect().left, y: e.clientY - this.root.getBoundingClientRect().top });
    });
    on(this.$('.kc-light.red'), 'click', stop(() => App.onRed(this)));
    on(this.$('.kc-light.yellow'), 'click', stop(() => App.onYellow(this)));
    on(this.$('.kc-light.green'), 'click', stop(() => App.onGreen(this)));
    on(this.stage, 'mousedown', e => { if (e.button === 0 && e.target === this.stage) App.onFrameDrag(e); });
    on(this.doc, 'keydown', e => { if (e.key === 'Escape' && this.cardState && this.cardState.closable) this.closeCard(); });
  }
  setHovering(on) { if (this.hovering === on) return; this.hovering = on; this.root.classList.toggle('hovering', on); this.refreshStatus(); if (!on) this.showDial(false, 300); }
  pointerGone() { this.setHovering(false); this.setHov(null); this.root.style.setProperty('--px', 0); this.root.style.setProperty('--py', 0); }
  setHov(h) {
    if (this.hovEl) this.hovEl.classList.remove('hov');
    this.hovEl = h || null; if (h) h.classList.add('hov');
    clearTimeout(this.tipT);
    const tip = h && (h.dataset.tip || '');
    if (tip) this.tipT = setTimeout(() => this.hovEl === h && this.showTip(h, h.dataset.tip), 380); else this.hideTip();
  }
  showTip(el, text, ms) {
    if (!text || !this.alive || !el) return; const t = this.tipEl, r = this.rel(el);
    t.textContent = text; t.classList.add('show');
    const tw = t.offsetWidth, th = t.offsetHeight, W = this.root.clientWidth;
    let y = r.t - th - 6; if (y < 2) y = r.t + r.h + 6;
    t.style.left = clamp(r.x - tw / 2, 2, W - tw - 2) + 'px'; t.style.top = y + 'px';
    clearTimeout(this.tipHideT); if (ms) this.tipHideT = setTimeout(() => this.hideTip(), ms);
  }
  hideTip() { clearTimeout(this.tipHideT); this.tipEl.classList.remove('show'); }
  parallax(e) {
    if (this.preview || this.cardState) return; const r = this.root.getBoundingClientRect();
    this.root.style.setProperty('--px', clamp(((e.clientX - r.left) / r.width - .5) * 2, -1, 1).toFixed(3));
    this.root.style.setProperty('--py', clamp(((e.clientY - r.top) / r.height - .5) * 2, -1, 1).toFixed(3));
  }
  rel(el) { const a = el.getBoundingClientRect(), b = this.root.getBoundingClientRect(); return { l: a.left - b.left, t: a.top - b.top, w: a.width, h: a.height, x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 }; }
  roomRect() { const r = this.rel(this.room); return { x: r.l, y: r.t, w: r.w, h: r.h }; }
  // 房间里某个横向位置（0 = 最左，1 = 最右）
  roomPoint(fx, fy = .5) { const r = this.rel(this.room); return { x: r.l + r.w * fx, y: r.t + r.h * fy }; }
  taPoint() { if (this.taShut && this.isOpen) { const r = this.rel(this.leaves.r); return { x: r.x, y: r.t + r.h * .45 }; } return this.roomPoint(.84, .55); }
  ksHead() { const r = this.rel(this.actor); return { x: r.x, y: r.t + r.h * .3 }; }
  busy() { return this.pending > 0; }
  run(fn) {
    this.pending++;
    const p = this.chain.then(() => this.alive ? fn() : null).catch(e => console.warn('动画出错', e)).finally(() => { this.pending--; });
    this.chain = p; return p;
  }

  /* ---------- 房间的样子：两个人各选各的风格，各按各的时间 ---------- */
  place(el, r) { if (!el || !r) return; Object.assign(el.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' }); }
  setStyles(me, ta) {
    const key = me + '|' + ta; if (key === this.styleKey) return; this.styleKey = key; this.styles = { me, ta };
    for (const [k, st] of Object.entries({ me, ta })) { const h = this.halves[k]; h.querySelector('.day').src = abs(roomImg(st, 'day')); h.querySelector('.night').src = abs(roomImg(st, 'night')); }
    const S = CONFIG.styles[me] || CONFIG.styles.cozy, art = S.art || {};
    this.place(this.spots.letters, S.letters); this.spots.letters.classList.toggle('art', !!art.letters);
    this.place(this.spots.jar, S.jar); this.spots.jar.classList.toggle('art', !!art.jar);
    const pk = S.plank; this.plank.classList.toggle('off', !pk);
    if (pk) { Object.assign(this.plank.style, { left: pk[0] * 100 + '%', top: pk[1] * 100 + '%', width: pk[2] * 100 + '%' }); this.plank.dataset.wood = S.wood || ''; }
  }
  // t 是 day / dusk / night
  setTimes(myT, taT) {
    const key = myT + '|' + taT; if (key === this.timeKey) return; this.timeKey = key;
    const room = t => t === 'night' ? 'night' : 'day';
    this.halves.me.dataset.t = room(myT); this.halves.ta.dataset.t = room(taT); this.places.room.dataset.t = room(myT);
    this.roofHalves.me.dataset.t = myT; this.roofHalves.ta.dataset.t = taT;
    this.places.study.classList.toggle('night', myT === 'night');
    this.ambient();
  }
  setNames(me, pn, bound) {
    const key = [me, pn, bound].join('|'); if (this.namesKey === key) return; this.namesKey = key;
    const mine = me || '我', theirs = bound ? pn : 'TA';
    this.plates.me.querySelector('.nm').textContent = mine; this.plates.me.querySelector('small').textContent = '这一半是我的';
    this.plates.ta.querySelector('.nm').textContent = theirs; this.plates.ta.querySelector('small').textContent = bound ? '这一半是 TA 的' : '还没挂上暗号';
    this.root.querySelectorAll('.kc-half-name.me').forEach(e => { e.textContent = mine; });
    this.root.querySelectorAll('.kc-half-name.ta').forEach(e => { e.textContent = theirs; });
    this.leaves.r.dataset.tip = bound ? `敲敲 ${theirs} 的门` : '';
  }
  setPlateGlow(on) { this.plates.me.classList.toggle('glow', !!on); }
  setMail(unread, pending) {
    const L = this.spots.letters; L.classList.toggle('has', unread > 0); L.classList.toggle('glow', unread > 0);
    L.querySelector('.badge').textContent = unread > 9 ? '9+' : (unread ? String(unread) : '');
    L.dataset.tip = unread ? `信 · ${unread} 封新的` : pending ? `信 · ${pending} 件在路上` : '信 · 写给 TA / 读 TA 的信';
    const p = this.plates.me; p.classList.toggle('has-mail', unread > 0); p.querySelector('.mail').textContent = unread ? String(Math.min(unread, 9)) : '';
  }
  setBadge(name, n, tip) {
    const el = this.spots[name]; if (!el) return; const b = el.querySelector('.badge');
    el.classList.toggle('has', n > 0); if (b) b.textContent = n > 9 ? '9+' : (n ? String(n) : '');
    if (tip) el.dataset.tip = tip;
  }
  glowSpot(name, on) { const el = this.spots[name]; if (el) el.classList.toggle('glow', !!on); }
  hopSpot(name) { const el = this.spots[name]; if (!el) return; el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); setTimeout(() => el.classList.remove('hop'), 700); }

  /* ---------- 看山 ---------- */
  setAnim(name) {
    if (this.anim === name) return;
    this.anim = name; const C = CONFIG.laptopClip;
    if (name === 'laptop') {                               // 拿出电脑、坐下，然后一直打字
      if (this.clip === 'in' || this.clip === 'loop') return;
      clearTimeout(this.clipT); this.clip = 'in'; this.showGif(C.in, true);
      this.clipT = setTimeout(() => { if (this.anim !== 'laptop') return; this.clip = 'loop'; this.loopAt = performance.now(); this.showGif(C.loop, true); }, C.inMs);
      return;
    }
    if (this.clip === 'loop' && !this.walking && name !== 'sway' && this.ksVisible()) {   // 等这一圈字打完，合上电脑站起来
      clearTimeout(this.clipT);
      const wait = C.loopMs - ((performance.now() - this.loopAt) % C.loopMs);
      this.clip = 'out'; this.clipDone = Date.now() + wait + C.outMs;
      this.clipT = setTimeout(() => {
        this.showGif(C.out, true);
        this.clipT = setTimeout(() => { this.clip = ''; this.showGif(CONFIG.kanshan[this.anim] || CONFIG.kanshan.idle); }, C.outMs);
      }, wait);
      return;
    }
    if (this.clip === 'out' && Date.now() < this.clipDone && name !== 'sway') return;   // 正在站起来，站好后再换
    clearTimeout(this.clipT); this.clip = '';
    if (name === 'browse') { this.showGif(CONFIG.browse.path, true); return; }   // 拿出电脑看一会儿，从第一帧开始
    this.showGif(CONFIG.kanshan[name] || CONFIG.kanshan.idle);
  }
  standing() { return this.clip === 'out' ? Math.max(0, this.clipDone - Date.now()) : 0; }
  showGif(path, restart) {
    const url = restart ? clipUrl(path) : abs(path);
    if (this.blobUrl) { const old = this.blobUrl; setTimeout(() => URL.revokeObjectURL(old), 1000); this.blobUrl = null; }
    if (url.startsWith('blob:')) this.blobUrl = url;
    this.img.src = url;
  }
  restAnim() { return this.dozing ? 'doze' : this.studying ? 'laptop' : 'idle'; }
  say(text, ms = 3200, link) {
    const b = this.bubbleEl; b.textContent = text;
    if (link) { const a = this.doc.createElement('a'); a.textContent = link.label; a.addEventListener('click', e => { e.stopPropagation(); App.openLink(link.url); }); b.append(document.createElement('br'), a); }
    b.classList.toggle('linked', !!link); b.classList.add('show');
    // 气泡不要被窗洞的边切掉：靠边时往里挪一点
    b.style.marginLeft = '0px';
    const rb = b.getBoundingClientRect(), rr = this.room.getBoundingClientRect(), pad = 6, k = 1 / .9;
    let dx = 0;
    if (rb.right + (rb.width * (k - 1)) / 2 > rr.right - pad) dx = rr.right - pad - rb.right - (rb.width * (k - 1)) / 2;
    if (rb.left - (rb.width * (k - 1)) / 2 < rr.left + pad) dx = rr.left + pad - rb.left + (rb.width * (k - 1)) / 2;
    b.style.marginLeft = Math.round(dx) + 'px';
    clearTimeout(this.sayT); this.sayT = setTimeout(() => b.classList.remove('show', 'linked'), ms);
  }
  hush() { clearTimeout(this.sayT); this.bubbleEl.classList.remove('show', 'linked'); }
  play(name, ms) {
    if (this.studying && this.anim === 'laptop') { this.busyUntil = Date.now() + ms; this.nextAct = this.busyUntil; return; }   // 专注时一直打字，不被打断
    this.setAnim(name); this.busyUntil = Date.now() + ms; this.nextAct = this.busyUntil; clearTimeout(this.restT); this.restT = setTimeout(() => { if (Date.now() >= this.busyUntil && this.alive && !this.walking) this.setAnim(this.restAnim()); }, ms + 30); }
  hearts(n = 3) { if (!this.ksVisible()) return; const k = this.ksHead(); this.fx.hearts(k.x, k.y, n); }
  ksVisible() { return !this.corner && this.isOpen; }
  ksNear() { return this.ksVisible() && (this.dest !== 'room' || this.pos !== 'ta'); }
  setDoze(on) {
    on = !!on; if (on === this.dozing) return; this.dozing = on;
    if (!this.walking && Date.now() >= this.busyUntil) this.setAnim(this.restAnim());
  }
  // 看山走到房间里的某个位置：me（我这边） / mid（中间） / ta（TA 那边）
  spotX(pos) {
    const goRight = pos === 'ta' && !this.taShut;
    return goRight ? 88 : 12;
  }
  moveTo(pos, walk = true) {
    const from = this.pos, fromX = this.curX != null ? this.curX : this.spotX(from); this.pos = pos;
    const x = this.spotX(pos); this.curX = x;
    this.actor.style.setProperty('--ax', x + '%');
    if (this.room) this.room.style.setProperty('--ax', x + '%');
    this.root.classList.toggle('actor-ta', pos === 'ta' && !this.taShut);
    if (!walk || fromX === x || !this.ksVisible()) {
      this.actor.classList.add('instant'); void this.actor.offsetWidth; this.actor.classList.remove('instant'); if (!this.walking) this.face(); return Promise.resolve();
    }
    this.walking = true; this.hush(); this.setAnim('sway');
    this.actor.classList.toggle('flip', x < fromX);
    clearTimeout(this.walkT);
    return new Promise(res => { this.walkT = setTimeout(() => { this.walking = false; this.face(); if (Date.now() >= this.busyUntil) this.setAnim(this.restAnim()); res(); }, 2450); });
  }
  // 看山的朝向：在 TA 那边、在星空的山坡上时，转过身朝着屋子中间
  face() {
    // 四个场景统一镜像规则：在左边（me）朝右看，在右边（ta 且门开着）镜像朝左看
    const flip = (this.pos === 'ta' && !this.taShut);
    this.actor.classList.toggle('flip', flip);
  }
  placeActor() {
    const a = this.actor, d = this.dest; if (!this.walking) this.face();
    a.classList.toggle('at-study', d === 'study'); a.classList.toggle('at-roof', d === 'roof'); a.classList.toggle('at-sky', d === 'sky');
    a.classList.toggle('hidden-actor', this.corner);
    this.refreshThink();
  }
  activity(pool, chatChance, chatLine) {
    const now = Date.now();
    if (!this.ksVisible() || this.walking || this.busy() || now < this.busyUntil || now < this.nextAct) return;
    if (this.dozing) { this.setAnim('doze'); return; }
    const a = weighted(pool);
    if (a === 'browse') this.play('browse', CONFIG.browse.ms); else this.setAnim(a);
    this.nextAct = now + rand(CONFIG.activitySeconds[0], CONFIG.activitySeconds[1]) * 1000;
    if (chatLine && Math.random() < chatChance && this.ksNear()) this.say(chatLine);
  }
  zzz() { if (!this.ksVisible() || this.anim !== 'doze') return; const k = this.ksHead(); this.fx.add({ x: k.x + 16, y: k.y + 6, vx: rand(5, 12), vy: -16, life: 2.6, s: 7, c: '#FFFFFF', shape: 'glyph', g: 'z', a: .85 }); }
  showBulb(on) { if (this.bulbEl) this.bulbEl.classList.toggle('on', !!on && !this.corner); }

  /* ---------- 门、把手 ---------- */
  setKnob(dest) {
    const d = DESTS[dest] || DESTS.room;
    this.doors.style.setProperty('--kc', d.c);
    this.dial.querySelectorAll('.kc-gem').forEach(g => g.classList.toggle('current', g.dataset.dest === dest));
    this.room.classList.remove('dest-room', 'dest-study', 'dest-roof', 'dest-sky'); this.room.classList.add('dest-' + dest);
    const moved = this.dest !== dest; this.dest = dest;
    if (dest === 'sky') this.sky.start(); else this.sky.stop();
    if (moved) { this.actor.classList.add('instant'); this.placeActor(); void this.actor.offsetWidth; this.actor.classList.remove('instant'); }   // 换地方时直接站好，不要滑过去
    else this.placeActor();
  }
  flashTag(text) {
    if (!this.tag || this.preview) return; this.tag.textContent = text; this.tag.classList.add('show');
    clearTimeout(this.tagT); this.tagT = setTimeout(() => this.tag.classList.remove('show'), 2600);
  }
  async turnKnob(dest) {
    if (this.dest === dest) return;
    const k = this.rel(this.knobs[0]); this.setKnob(dest);
    this.knobs.forEach(el => el.animate([{ transform: 'translateY(-50%) rotate(0)' }, { transform: 'translateY(-50%) rotate(-24deg)', offset: .4 }, { transform: 'translateY(-50%) rotate(0)' }], { duration: 600, easing: 'ease-in-out' }));
    this.fx.sparks(k.x, k.y, 9, (DESTS[dest] || DESTS.room).c);
    await sleep(680);
  }
  async openDoor() {
    if (this.isOpen) return; this.isOpen = true; this.showDial(false);
    this.knobs.forEach(el => el.animate([{ transform: 'translateY(-50%) rotate(0)' }, { transform: 'translateY(-50%) rotate(-32deg)', offset: .5 }, { transform: 'translateY(-50%) rotate(0)' }], { duration: 520, easing: 'ease-in-out' }));
    await sleep(360);
    this.doors.classList.add('moving', 'open');
    const o = { duration: 1600, easing: 'cubic-bezier(.42,0,.2,1)' };
    const a = this.leaves.l.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-5deg)', offset: .12 }, { transform: 'rotateY(-104deg)', offset: .8 }, { transform: 'rotateY(-100deg)' }], o);
    if (!this.taShut) this.leaves.r.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(5deg)', offset: .12 }, { transform: 'rotateY(104deg)', offset: .8 }, { transform: 'rotateY(100deg)' }], o);
    setTimeout(() => this.ambient(), 500);
    await a.finished.catch(() => {});
    this.doors.classList.remove('moving'); this.ambient(); this.refreshThink();
    if (Date.now() >= this.busyUntil && !this.walking) this.setAnim(this.restAnim());
  }
  async closeDoor() {
    if (!this.isOpen) return; this.isOpen = false; this.closeAsk();
    this.doors.classList.add('moving'); this.doors.classList.remove('open', 'peek');
    const o = { duration: 1250, easing: 'cubic-bezier(.55,0,.35,1)' };
    const a = this.leaves.l.animate([{ transform: 'rotateY(-100deg)' }, { transform: 'rotateY(1.6deg)', offset: .86 }, { transform: 'rotateY(0deg)' }], o);
    if (!this.taShut) this.leaves.r.animate([{ transform: 'rotateY(100deg)' }, { transform: 'rotateY(-1.6deg)', offset: .86 }, { transform: 'rotateY(0deg)' }], o);
    await a.finished.catch(() => {});
    this.doors.classList.remove('moving'); this.ambient(); this.refreshThink();
    const r = this.rel(this.doors); this.fx.puffs(r.x, r.t + r.h * .97, 6);
  }
  refreshThink() { this.thinkEl.classList.toggle('ok', this.isOpen && !this.corner); }
  showDial(on, delay = 0) {
    clearTimeout(this.dialT);
    if (!on) { this.dialT = setTimeout(() => this.dial.classList.remove('show'), delay); return; }
    if (this.isOpen || this.busy() || this.preview || this.cardState) return;
    this.dial.classList.add('show');
  }
  goto(dest, open) {
    return this.run(async () => {
      if (this.isOpen && (this.dest !== dest || !open)) await this.closeDoor();
      if (this.dest !== dest) await this.turnKnob(dest);
      if (open && !this.isOpen) { await this.openDoor(); if (dest !== 'room') this.flashTag(DESTS[dest].name); }
      if (open && dest === 'sky') { this.sky.hello(); this.sky.allowTip(1800); }
    });
  }
  // 不要动画，直接摆好
  snap(open, dest = 'room') {
    [this.leaves.l, this.leaves.r, this.actor].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    this.setKnob(dest);
    this.isOpen = !!open; this.doors.classList.toggle('open', this.isOpen); this.doors.classList.remove('moving', 'peek', 'knock');
    this.moveTo(this.pos, false); this.placeActor(); this.refreshThink(); this.ambient();
  }
  ambient() {
    if (!this.alive) return;
    if ((this.isOpen || this.preview) && this.dest !== 'sky' && !this.corner) {
      const night = this.dest === 'room' ? this.halves.me.dataset.t === 'night' : this.dest === 'roof' ? this.roofHalves.me.dataset.t !== 'day' : this.places.study.classList.contains('night');
      this.fx.setAmbient(night ? 'fireflies' : 'motes', this.roomRect());
    } else this.fx.setAmbient(null);
  }

  /* ---------- TA 的门：TA 在窗前时开着，不在时关着 ---------- */
  setTaDoor(shut, animate = true) {
    shut = !!shut; if (shut === !!this.taShut) return;
    this.taShut = shut; this.doors.classList.toggle('ta-shut', shut);
    const leaf = this.leaves.r;
    if (animate && this.isOpen && !this.doors.classList.contains('moving') && !this.corner) {
      const o = { duration: shut ? 1250 : 1600, easing: shut ? 'cubic-bezier(.55,0,.35,1)' : 'cubic-bezier(.42,0,.2,1)' };
      leaf.animate(shut ? [{ transform: 'rotateY(100deg)' }, { transform: 'rotateY(-1.6deg)', offset: .86 }, { transform: 'rotateY(0deg)' }]
        : [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(5deg)', offset: .12 }, { transform: 'rotateY(104deg)', offset: .8 }, { transform: 'rotateY(100deg)' }], o);
      if (!shut) setTimeout(() => { if (!this.alive) return; const p = this.roomPoint(.75, .45); this.fx.sparks(p.x, p.y, 14, '#CFE3FF'); }, 900);
    }
    // 看山守在门口 / 回到原来的位置
    if (this.dest === 'room') this.moveTo(this.pos, animate && this.isOpen && !this.corner);
  }
  // 敲某一扇门：咚、咚、咚
  knockLeaf(side) {
    const leaf = this.leaves[side === 'l' ? 'l' : 'r'], open = this.isOpen && !(side === 'r' && this.taShut);
    const base = open ? (side === 'l' ? -100 : 100) : 0, k = side === 'l' ? -1 : 1, d = open ? 4 * k : 2.2 * k;
    leaf.animate([{ transform: `rotateY(${base}deg)` }, { transform: `rotateY(${base + d}deg)`, offset: .15 }, { transform: `rotateY(${base}deg)`, offset: .3 },
      { transform: `rotateY(${base + d}deg)`, offset: .48 }, { transform: `rotateY(${base}deg)`, offset: .63 }, { transform: `rotateY(${base + d}deg)`, offset: .8 }, { transform: `rotateY(${base}deg)` }], { duration: 1000, easing: 'ease-out' });
    const r = this.rel(leaf), x = r.x, y = r.t + r.h * .42;
    [0, 330, 660].forEach((t, i) => setTimeout(() => { if (!this.alive) return; this.fx.ripple(x + (i - 1) * 8, y + (i % 2) * 10); this.sayAt('咚', x + (i - 1) * 14, y - 12 + (i % 2) * 12); }, t));
  }
  // 看穿窗户：在 (x, y) 处开一个半径 r 的透明圆
  setSee(x, y, r) {
    const st = this.root.style;
    if (r <= 0) { this.root.classList.remove('seeing'); if (this.lens) this.lens.classList.remove('show'); return; }
    this.root.classList.add('seeing'); st.setProperty('--sx', x + 'px'); st.setProperty('--sy', y + 'px'); st.setProperty('--sr', r + 'px');
    if (!this.lens) { this.lens = this.doc.createElement('div'); this.lens.className = 'kc-lens'; this.doc.body.appendChild(this.lens); }
    const L = this.lens, R = r * .66, b = this.root.getBoundingClientRect();
    Object.assign(L.style, { left: (b.left + x - R) + 'px', top: (b.top + y - R) + 'px', width: R * 2 + 'px', height: R * 2 + 'px' }); L.classList.add('show');
  }

  /* ---------- 敲门、摸头、来到窗前 ---------- */
  knockFx(at) {
    const d = this.doors, r = this.rel(d);
    const x = at ? at.x : r.x, y = at ? at.y : r.t + r.h * .42;
    if (!at) {
      if (this.isOpen) { d.classList.remove('peek'); void d.offsetWidth; d.classList.add('peek'); setTimeout(() => d.classList.remove('peek'), 2100); }
      else { d.classList.remove('knock'); void d.offsetWidth; d.classList.add('knock'); setTimeout(() => d.classList.remove('knock'), 900); }
    }
    this.fx.ripple(x, y); this.sayAt('咚', x - 12, y - 14);
    setTimeout(() => { if (!this.alive) return; this.fx.ripple(x + 10, y + 12); this.sayAt('咚', x + 16, y + 2); }, 400);
  }
  // TA 在 TA 那一半轻轻敲了敲：在我这边对应的位置（TA 的那一半）冒出涟漪
  knocked(pn) {
    this.knockLeaf('l');
    if (this.ksNear() && !this.busy() && !this.walking) setTimeout(() => { this.play('wave', 2600); this.say(`${pn} 在那边敲了敲`, 2600); this.hearts(2); }, 800);
    else { this.status('✊', `${pn} 敲了敲`, 'TA 在想你'); this.flash(6000); }
  }
  patted(pn) {
    const line = fill(pick(CONFIG.lines.patted), { p: pn });
    if (this.ksVisible()) { const k = this.ksHead(); this.fx.hearts(k.x, k.y, 4); if (!this.busy() && !this.walking) { this.play('wave', 2600); this.say(line, 2800); } }
    else { this.status('🤍', line, ''); this.flash(5000); }
  }
  entered(pn) {
    if (this.ksNear() && !this.busy() && !this.walking && !this.dozing) { this.play('wave', 2400); this.say(`${pn} 来到窗前啦`, 2600); }
    else { this.status('🪟', `${pn} 来到窗前`, ''); this.flash(5000); }
    const p = this.taPoint(); this.fx.sparks(p.x, p.y, 10, '#CFE3FF');
  }
  sayAt(text, x, y) {
    const s = this.doc.createElement('span'); s.className = 'kc-say'; s.textContent = text; s.style.left = x + 'px'; s.style.top = y + 'px'; this.root.appendChild(s);
    s.animate([{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-85%) scale(1.15)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-160%) scale(1)', opacity: 0 }], { duration: 1150, easing: 'ease-out' })
      .finished.then(() => s.remove(), () => s.remove());
  }

  /* ---------- 信 ---------- */
  spotPoint(name) {
    const el = this.spots[name];
    if ((name === 'letters' || name === 'jar') && this.dest !== 'room' && this.gift.classList.contains('show')) return this.rel(this.gift);
    if (el && this.isOpen && this.dest === 'room' && (name === 'letters' || name === 'jar')) return this.rel(el);
    const r = this.rel(this.plates.me); return { x: r.x, y: r.y, l: r.l, t: r.t, w: r.w, h: r.h };
  }
  mailArrived(pn, kind) {
    const line = kind === 'jar' ? `${pn} 寄来一瓶星光` : kind === 'know' ? `${pn} 分享了一个小知识` : `${pn} 的信到啦`;
    const target = kind === 'know' ? null : 'letters', away = this.isOpen && this.dest !== 'room';
    if (this.isOpen && this.dest === 'room' && target) {
      this.flyTo(kind === 'jar' ? 'jar' : 'letter', this.taPoint(), this.spotPoint(target)).then(() => this.hopSpot(target));
    } else if (away && target) {
      this.giftHold = Date.now() + 1400;
      const g = this.rel(this.gift); this.flyTo(kind === 'jar' ? 'jar' : 'letter', this.taPoint(), { x: g.x, y: g.y });
    }
    const hint = kind === 'know' ? '去小书房的书架看看' : away ? '就在你左手边，点开看看' : '点架子上的信看看';
    if (this.ksNear() && !this.busy() && !this.walking) setTimeout(() => { this.play('wave', 2600); this.say(away && target ? line + '，点开看看' : line, 3000); }, 900);
    else { this.status(kind === 'jar' ? '✨' : kind === 'know' ? '💡' : '💌', line, hint); this.flash(6000); }
  }
  async flyTo(kind, from, to, seal) {
    const el = this.doc.createElement('div'); el.className = kind === 'jar' ? 'kc-flyjar' : 'kc-flyenv';
    if (seal) el.style.setProperty('--seal', seal);
    el.style.left = '0px'; el.style.top = '0px'; this.root.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    const x0 = from.x - w / 2, y0 = from.y - h / 2, x1 = to.x - w / 2, y1 = to.y - h / 2;
    const a = el.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(1.5) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${x0}px, ${y0 - 8}px) scale(1.4) rotate(-4deg)`, opacity: 1, offset: .14 },
      { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 40}px) scale(1) rotate(9deg)`, opacity: 1, offset: .58 },
      { transform: `translate(${x1}px, ${y1}px) scale(.55) rotate(0deg)`, opacity: 1, offset: .9 },
      { transform: `translate(${x1}px, ${y1 + 4}px) scale(.35)`, opacity: 0 }
    ], { duration: 1350, easing: 'cubic-bezier(.4,0,.3,1)' });
    const trail = setInterval(() => { const r = this.rel(el); this.fx.trail(r.x, r.y, kind === 'jar' ? '#FFC4DA' : '#FFE9A8'); }, 45);
    await a.finished.catch(() => {}); clearInterval(trail); el.remove();
  }

  // 在书房 / 天台 / 星空时，最新一件没打开的信或星光瓶飘在左手边
  setGift(m) {
    const g = this.gift, show = !!m && this.isOpen && !this.corner && this.dest !== 'room' && Date.now() >= this.giftHold;
    if (show) {
      if (this.giftId !== m.id) { this.giftId = m.id; g.classList.toggle('jar', m.type === 'jar'); g.classList.toggle('letter', m.type !== 'jar'); g.dataset.tip = m.type === 'jar' ? `${m.nick || 'TA'} 寄来的星光 · 点开看看` : `${m.nick || 'TA'} 的信 · 点开看看`; }
      g.classList.add('show');
    } else { g.classList.remove('show'); if (!m) this.giftId = ''; }
  }
  // 窗户下沿的专注小标签 + 书桌上时钟的进度圈
  setFocus(mine, theirs, pn) {
    const set = (el, f, label) => {
      el.classList.toggle('show', !!f && !this.corner && !this.preview);
      if (f) { const t = label + Focus.clock(Focus.left(f)); const sp = el.querySelector('span'); if (sp.textContent !== t) sp.textContent = t; }
    };
    set(this.focusEls.me, mine, '专注中 ');
    set(this.focusEls.ta, theirs, `${pn} 专注中 `);
    if (theirs) this.focusEls.ta.dataset.tip = theirs.topic ? `${pn} 在专注：${theirs.topic}` : `${pn} 在专注`;
    if (this.ring) this.ring.setAttribute('stroke-dashoffset', String(Math.round(66 * (1 - (mine ? Focus.progress(mine) : 0)))));
    if (this.spots.clock) { this.spots.clock.classList.toggle('on', !!mine); this.spots.clock.dataset.tip = mine ? `专注中 · 还剩 ${Focus.clock(Focus.left(mine))}` : '专注时钟'; }
  }

  /* ---------- 状态小卡片 ---------- */
  status(ic, t1, t2) {
    const s = this.statusEl; if (s.dataset.t1 === t1 && s.dataset.t2 === (t2 || '')) return;
    const changed = s.dataset.t1 !== t1;
    s.querySelector('.ic').textContent = ic; s.querySelector('.t1').textContent = t1; s.querySelector('.t2').textContent = t2 || '';
    s.dataset.t1 = t1; s.dataset.t2 = t2 || '';
    if (changed && s.dataset.ready) { s.classList.remove('pulse'); void s.offsetWidth; s.classList.add('pulse'); }
    s.dataset.ready = '1';
  }
  flash(ms = 5000) { this.flashUntil = Date.now() + ms; this.refreshStatus(); clearTimeout(this.flashT); this.flashT = setTimeout(() => this.refreshStatus(), ms + 60); }
  refreshStatus() { this.statusEl.classList.toggle('show', !this.cardState && !this.corner && !this.preview && (this.hovering || Date.now() < this.flashUntil)); }

  /* ---------- 和看山说话（只有自己看得到） ---------- */
  openAsk() { if (!this.ksVisible()) return; this.askEl.classList.add('show'); const i = this.askEl.querySelector('input'); i.value = ''; setTimeout(() => i.focus(), 60); }
  closeAsk() { this.askEl && this.askEl.classList.remove('show'); }
  submitAsk() { const i = this.askEl.querySelector('input'), q = i.value.trim(); if (!q) return; this.closeAsk(); App.ask(this, q); }

  /* ---------- 卡片：从屋里的东西上展开，盖在窗前 ---------- */
  openCard({ from, html, cls = '', closable = true, onMount, onClose }) {
    this.closeCard(true); this.closeAsk(); this.hideTip(); this.showDial(false);
    const veil = this.doc.createElement('div'), card = this.doc.createElement('div');
    veil.className = 'kc-veil'; veil.dataset.hit = '';
    card.className = 'kc-card ' + cls; card.dataset.hit = '';
    card.innerHTML = `<canvas class="amb"></canvas>${closable ? '<button class="x" title="收起">✕</button>' : ''}<div class="inner">${html}</div>`;
    this.root.append(veil, card); this.root.classList.add('dim');
    const st = { card, veil, onClose, closable }; this.cardState = st; this.refreshStatus();
    const W = this.root.clientWidth, H = this.root.clientHeight, o = from ? this.rel(from) : { x: W / 2, y: H / 2 };
    st.dx = Math.round(o.x - W / 2); st.dy = Math.round(o.y - H / 2);
    card.animate([
      { transform: `translate(calc(-50% + ${st.dx}px), calc(-50% + ${st.dy}px)) scale(.1) rotate(-8deg)`, opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(1.02) rotate(0deg)', opacity: 1, offset: .72 },
      { transform: 'translate(-50%, -50%) scale(1) rotate(0deg)', opacity: 1 }
    ], { duration: 520, easing: 'cubic-bezier(.3,.9,.4,1)' });
    veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    st.fx = new FX(card.querySelector('canvas.amb'), this.win);
    st.fx.setAmbient('card', { x: 0, y: 0, w: card.clientWidth, h: card.clientHeight });
    if (from) this.fx.sparks(o.x, o.y, 10);
    if (closable) { veil.addEventListener('click', () => this.closeCard()); card.querySelector('.x').addEventListener('click', e => { e.stopPropagation(); this.closeCard(); }); }
    if (onMount) onMount(card.querySelector('.inner'), card);
    return card;
  }
  closeCard(instant) {
    const st = this.cardState; if (!st) return Promise.resolve();
    this.cardState = null; this.root.classList.remove('dim'); this.refreshStatus();
    const done = () => { st.fx.destroy(); st.card.remove(); st.veil.remove(); if (st.onClose) st.onClose(); };
    if (instant) { done(); return Promise.resolve(); }
    const a = st.card.animate([
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${st.dx}px), calc(-50% + ${st.dy}px)) scale(.1) rotate(6deg)`, opacity: 0 }
    ], { duration: 340, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
    st.veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, fill: 'forwards' });
    return a.finished.then(done, done);
  }
  cardInner() { return this.cardState ? this.cardState.card.querySelector('.inner') : null; }

  /* ---------- 星光瓶：星光只在窗洞里飘 ---------- */
  async playJar(recipe) {
    const r = sanitizeRecipe(recipe);
    if (r.caption) { this.captionEl.textContent = r.caption; this.captionEl.classList.add('show'); }
    await this.fx.play(r, this.roomRect());
    this.captionEl.classList.remove('show');
  }
  bar(buttons) {
    this.closeBar(); const b = this.doc.createElement('div'); b.className = 'kc-bar'; b.dataset.hit = '';
    buttons.forEach(o => { const x = this.doc.createElement('button'); x.className = 'kc-btn ' + (o.cls || ''); x.textContent = o.label; x.addEventListener('click', e => { e.stopPropagation(); o.fn(); }); b.appendChild(x); });
    this.root.appendChild(b); this.barEl = b;
    b.animate([{ opacity: 0, transform: 'translateX(-50%) translateY(12px)' }, { opacity: 1, transform: 'translateX(-50%)' }], { duration: 320, easing: 'ease-out' });
  }
  closeBar() { if (this.barEl) { this.barEl.remove(); this.barEl = null; } }

  /* ---------- 关窗 / 开窗：看山挥挥手，把门关上就好 ---------- */
  farewell({ line = '', hop = false } = {}) {
    this.closeCard(true); this.closeAsk(); this.hideTip(); this.showDial(false); this.closeBar(); this.showBulb(false);
    return this.run(async () => {
      if (line && this.ksVisible()) {
        this.walking = false; clearTimeout(this.walkT);
        this.setAnim('wave'); this.say(line, 1900); this.hearts(2); await sleep(1700);
        if (hop) {   // 从窗户里跳出来，往角落跑
          const a = this.actor.animate([
            { transform: 'translateX(-50%) translateY(0) scale(1)', opacity: 1 },
            { transform: 'translateX(-38%) translateY(-16%) scale(1.12)', opacity: 1, offset: .4 },
            { transform: 'translateX(60%) translateY(8%) scale(1.25)', opacity: 0 }
          ], { duration: 650, easing: 'ease-in', fill: 'forwards' });
          await a.finished.catch(() => {}); this.actor.classList.add('hidden-actor'); a.cancel();
        }
      }
      if (this.isOpen) await this.closeDoor();
      this.hush();
      const r = this.rel(this.stage); this.fx.stardust({ x: r.l, y: r.t, w: r.w, h: r.h });
      this.root.classList.add('fading', 'gone'); this.fx.setAmbient(null); await sleep(1250);
      this.root.classList.remove('fading');
    });
  }
  welcome({ greet = true, pos } = {}) {
    return this.run(async () => {
      const r0 = this.rel(this.stage);
      if (pos) this.pos = pos;
      this.snap(false, 'room');
      this.root.classList.add('fading'); void this.root.offsetWidth;
      this.fx.stardust({ x: r0.l, y: r0.t, w: r0.w, h: r0.h }, true);
      this.root.classList.remove('gone'); await sleep(950); this.root.classList.remove('fading');
      this.setAnim(this.restAnim());
      await this.openDoor();
      if (greet && this.ksNear() && !this.dozing) { this.setAnim('wave'); this.say(typeof greet === 'string' ? greet : pick(CONFIG.lines.greet), 2800); this.hearts(3); this.busyUntil = Date.now() + 3000; this.nextAct = this.busyUntil; setTimeout(() => { if (Date.now() >= this.busyUntil && !this.walking) this.setAnim(this.restAnim()); }, 3050); }
      else this.flash(6000);
    });
  }

  destroy() { this.alive = false; this.fx.destroy(); this.sky.stop(); this.closeCard(true); this.win.removeEventListener('resize', this.onResize); this.root.remove(); }
}

/* ---------- 躲到角落：看山从屏幕边上探出头 ---------- */
class CornerView {
  constructor(host, win) {
    this.doc = host.ownerDocument; this.win = win;
    const el = this.doc.createElement('div'); el.className = 'kc-corner hidden';
    el.innerHTML = '<canvas class="kc-fx"></canvas><div class="peek" data-hit data-hov><img alt=""></div><div class="mail-dot hidden">💌</div><div class="cb"></div>';
    host.appendChild(el); this.el = el;
    this.img = el.querySelector('.peek img'); this.peekEl = el.querySelector('.peek'); this.dot = el.querySelector('.mail-dot'); this.cb = el.querySelector('.cb');
    this.fx = new FX(el.querySelector('canvas'), win);
    // 点一下回到窗户；按住拖动可以换个位置（桌面版）
    let down = null, dragged = false;
    this.peekEl.addEventListener('pointerdown', e => { if (e.button === 0) { down = { x: e.screenX, y: e.screenY }; dragged = false; } });
    this.peekEl.addEventListener('pointermove', e => {
      if (!down || dragged || !(e.buttons & 1)) return;
      if (Math.abs(e.screenX - down.x) + Math.abs(e.screenY - down.y) > 5) { dragged = true; this.peekEl.classList.add('dragging'); App.onCornerDrag(); }
    });
    this.doc.addEventListener('pointerup', () => { down = null; setTimeout(() => this.peekEl.classList.remove('dragging'), 50); });
    this.peekEl.addEventListener('click', e => { e.stopPropagation(); if (dragged) { dragged = false; return; } App.exitCorner(); });
    this.setSide('r');
    this.peekEl.addEventListener('mouseenter', () => this.peekEl.classList.add('hov')); this.peekEl.addEventListener('mouseleave', () => this.peekEl.classList.remove('hov'));
  }
  show(doze, unread) {
    this.el.classList.remove('hidden'); this.update(doze, unread);
    this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
    setTimeout(() => { const W = this.el.clientWidth, H = this.el.clientHeight; this.fx.sparks(W * .7, H * .7, 14); }, 200);
  }
  hide() { this.el.classList.add('hidden'); this.pointerGone(); }
  // 在屏幕右边：看山朝左；在左边：朝右
  setSide(side) { this.side = side === 'l' ? 'l' : 'r'; this.el.classList.toggle('side-l', this.side === 'l'); this.el.classList.toggle('side-r', this.side === 'r'); }
  pointerGone() { this.peekEl.classList.remove('hov'); }
  update(doze, unread) {
    const src = abs(CONFIG.kanshan[doze ? 'doze' : 'idle']);
    if (this.img.getAttribute('src') !== src) this.img.src = src;
    this.dot.classList.toggle('hidden', !unread);
    this.cb.textContent = unread ? `有 ${unread} 件新的 · 点我回窗户` : '点我回到窗户';
  }
  knocked() {
    this.peekEl.animate([{ rotate: '0deg' }, { rotate: '-6deg' }, { rotate: '5deg' }, { rotate: '0deg' }], { duration: 480, iterations: 2 });
    this.cb.classList.add('show'); setTimeout(() => this.cb.classList.remove('show'), 3000);
    const W = this.el.clientWidth, H = this.el.clientHeight; this.fx.ripple(W * .6, H * .55);
  }
}

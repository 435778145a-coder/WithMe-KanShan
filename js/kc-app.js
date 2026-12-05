'use strict';
/* =====================================================================
   开窗 · 总调度
   桌面版：透明窗口，窗户以外的地方点击会穿透到下面的软件；切换桌面、全屏时窗户都在
           红 = 关上窗户（看山回到菜单栏 / 托盘里等你）   黄 = 让看山躲到屏幕角落   绿 = 换个大小
   网页版：主页 + 浏览器的桌面浮窗（Chrome / Edge）
   本地测试：网址加 ?as=A 和 ?as=B，两个标签页就是两个人
   ===================================================================== */
const App = {
  settings: null, mode: 'web', scene: null, cornerView: null, pip: null, floatEl: null, preview: null, homeFx: null,
  shown: false, corner: false, onboarding: false, closing: false, visit: null,
  lastActive: Date.now(), lastPresent: null, lastHb: 0, lastCareAt: 0, lastChatAt: Date.now(), lastZ: 0,
  knockAt: 0, patAt: 0, enterAt: 0, bulbAt: 0, trayText: '',

  defaults() { return { nick: '', sleep: '23:30', wake: '07:30', tz: '', size: 1, chat: 'rarely', style: 'cozy', interests: '', ai: {}, myAi: null, aiFromTa: false, aiShare: false, devSee: false, devTop: true }; },
  init() {
    const st = Store.get('settings', null); this.settings = st ? Object.assign(this.defaults(), st) : null;
    if (IS_APP) document.documentElement.classList.add('app');
    preload(); Mail.init(); Know.init(); Diary.init(); Focus.init(); Care.init();
    Sync.init();
    if (IS_APP) this.initApp(); else this.initWeb();
    this.planBulb(true);
    setInterval(() => this.tick(), 1000);
    window.addEventListener('beforeunload', () => { this.shown = false; Sync.presence(); });
  },

  /* ---------- 我是谁 ---------- */
  device() { let d = Store.get('device'); if (!d || String(d).length < 24) { d = deviceId(); Store.set('device', d); } return d; },
  nick() { return (this.settings && this.settings.nick) || ''; },
  tz() { return (this.settings && this.settings.tz) || systemTz(); },
  style() { const s = this.settings && this.settings.style; return CONFIG.styles[s] ? s : 'cozy'; },
  saveSettings() { Store.set('settings', this.settings); },
  isPresent() { const idle = (IS_APP ? CONFIG.idleMinutes : CONFIG.webIdleMinutes) * 60000; return this.shown && (Focus.active() || Date.now() - this.lastActive < idle); },
  touch() { this.touchAt(Date.now()); },
  touchAt(t) { const was = this.isPresent(); if (t > this.lastActive) this.lastActive = t; if (!was && this.isPresent()) this.onPresenceChange(); },
  onPresenceChange() { this.lastPresent = this.isPresent(); Sync.presence(); if (Care.update()) this.onCare(); this.render(); },
  presenceInfo() { const st = this.settings || {}; return { nick: st.nick || '', tz: this.tz(), sleep: st.sleep || '23:30', wake: st.wake || '07:30', present: this.isPresent(), awake: Care.me().awake, style: this.style(), focus: Focus.info() }; },
  lateNight() { const st = this.settings || {}; return Care.inSleep(this.tz(), st.sleep, st.wake); },

  /* ---------- 桌面版 ---------- */
  initApp() {
    ['home', 'home-amb'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
    const host = document.getElementById('win'); host.classList.remove('hidden');
    this.mode = 'app'; this.shown = true; this.lastActive = Date.now();
    this.scene = new Scene(host, window); this.cornerView = new CornerView(document.body, window);
    this.afterMount();
    this.startPointer(); this.startIdle();
    if (this.settings && this.settings.devTop === false) AppWin.top(false);
    try { AppWin.w().onMoved(() => { if (!this.corner) return; clearTimeout(this.cornerT); this.cornerT = setTimeout(() => this.settleCorner(), 400); }); } catch (e) {}
    AppWin.listen('kc-open', () => this.reopen());
    AppWin.listen('kc-corner', () => this.cornerFromTray());
    AppWin.listen('kc-close', () => this.closeWindow());
    AppWin.listen('kc-quit', () => { this.shown = false; Sync.presence(); });
  },
  // 点击穿透：鼠标在窗户、挂件、卡片上时窗口接收点击，其余地方让点击落到下面的软件
  async startPointer() {
    const W = AppWin.w(); if (!W || !TAURI.window.cursorPosition) return;
    let pos = await AppWin.outerPos(), sf = await AppWin.scale(), last = null, ignoring = false, fails = 0, still = null, seeing = false;
    try { W.onMoved(e => { pos = e.payload; }); } catch (e) {}
    setInterval(async () => { const p = await AppWin.outerPos(); if (p) pos = p; sf = await AppWin.scale() || sf; }, 1500);
    const loop = async () => {
      try {
        if (this.shown) {
          const c = await TAURI.window.cursorPosition();
          if (last && Math.abs(c.x - last.x) + Math.abs(c.y - last.y) > 2) this.touch();
          last = c;
          if (pos) {
            const x = (c.x - pos.x) / sf, y = (c.y - pos.y) / sf, inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
            const el = inside ? document.elementFromPoint(x, y) : null, hit = !!(el && el.closest('[data-hit]'));
            const s = this.scene, dev = !!(this.settings && this.settings.devSee) && !this.corner && !this.onboarding && !this.closing && s && !s.cardState && !s.busy() && !(s.askEl && s.askEl.classList.contains('show'));
            if (seeing) {   // 看穿中：鼠标移出窗户就恢复；这期间整扇窗都不接点击，点到的是后面的东西
              if (!inside || !dev) { seeing = false; this.endSee(); } else this.seeAt(x, y);
              if (!ignoring) { ignoring = true; await AppWin.ignore(true); if (s) s.pointerGone(); }
            } else {
              const now = Date.now();
              if (dev && inside && hit) {
                if (!still || Math.abs(c.x - still.x) + Math.abs(c.y - still.y) > 4 * sf) still = { x: c.x, y: c.y, t: now };
                else if (now - still.t > CONFIG.seeDwellMs) { seeing = true; still = null; this.startSee(x, y); if (!ignoring) { ignoring = true; await AppWin.ignore(true); s.pointerGone(); } }
              } else still = null;
              if (!seeing && hit === ignoring) { ignoring = !hit; await AppWin.ignore(ignoring); if (ignoring) { if (this.scene) this.scene.pointerGone(); if (this.cornerView) this.cornerView.pointerGone(); } }
            }
          }
        }
        fails = 0;
      } catch (e) {
        if (++fails > 25) { try { await AppWin.ignore(false); } catch (x) {} console.warn('点击穿透已关闭', e); return; }
      }
      setTimeout(loop, 50);
    };
    loop();
  },
  // 系统级的"多久没碰键盘鼠标"（桌面版才有）；拿不到就只看鼠标有没有动
  startIdle() {
    const inv = TAURI && TAURI.core && TAURI.core.invoke; if (!inv) return;
    const poll = async () => { try { const s = await inv('idle_seconds'); if (typeof s === 'number' && isFinite(s) && s >= 0) this.touchAt(Date.now() - s * 1000); } catch (e) {} };
    setInterval(poll, 5000); poll();
  },
  onFrameDrag() { if (IS_APP) AppWin.drag(); },
  // 看穿窗户：透明圆慢慢张开，跟着鼠标走
  startSee(x, y) { this.seeXY = { x, y }; this.seeTarget = Math.max(130, innerWidth * .3); this.seeAnim(); },
  seeAt(x, y) { this.seeXY = { x, y }; const s = this.scene; if (s && this.seeR > 0 && !this.seeRaf) { const b = s.root.getBoundingClientRect(); s.setSee(x - b.left, y - b.top, this.seeR); } },
  endSee() { this.seeTarget = 0; this.seeAnim(); },
  seeAnim() {
    if (this.seeRaf) return; this.seeR = this.seeR || 0;
    const step = () => {
      const s = this.scene; this.seeR += (this.seeTarget - this.seeR) * .16; if (Math.abs(this.seeTarget - this.seeR) < .6) this.seeR = this.seeTarget;
      if (s && this.seeXY) { const b = s.root.getBoundingClientRect(); s.setSee(this.seeXY.x - b.left, this.seeXY.y - b.top, this.seeR); }
      this.seeRaf = this.seeR !== this.seeTarget ? requestAnimationFrame(step) : 0;
    };
    this.seeRaf = requestAnimationFrame(step);
  },
  // 躲在角落的看山被拖动了：放下后看它在屏幕哪边，脸朝屏幕里面
  onCornerDrag() { if (IS_APP) AppWin.drag(); },
  async settleCorner() {
    if (!this.corner || !this.cornerView) return;
    const p = await AppWin.outerPos(), m = await AppWin.monitor(), real = await AppWin.innerSize(); if (!p || !m) return;
    const cx = p.x + (real ? real.width : 0) / 2, side = cx < m.position.x + m.size.width / 2 ? 'l' : 'r';
    this.cornerView.setSide(side); Store.set('cornerPos', { x: p.x, y: p.y, side });
  },

  /* ---------- 网页版 ---------- */
  initWeb() {
    const w = document.getElementById('win'); if (w) w.remove();
    document.getElementById('home').classList.remove('hidden');
    const amb = document.getElementById('home-amb'); this.homeFx = new FX(amb, window);
    const fit = () => this.homeFx.setAmbient('home', { x: 0, y: 0, w: innerWidth, h: innerHeight }); fit(); window.addEventListener('resize', fit);
    this.preview = new Scene(document.getElementById('h-pv'), window, { preview: true });
    this.preview.snap(true); this.preview.sky.setItems(Mail.items);
    document.getElementById('h-open').addEventListener('click', () => this.openWindow());
    if (PROFILE) { const b = document.createElement('div'); b.className = 'kc-test-badge'; b.textContent = '本地测试 · ' + PROFILE + ' 的视角'; document.body.appendChild(b); }
    ['pointermove', 'pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => this.touch(), { passive: true }));
    const hint = document.getElementById('h-hint');
    if (PROFILE) hint.innerHTML = `现在是 <b>${esc(PROFILE)}</b> 的视角。另开一个标签页，网址末尾改成 <b>?as=${PROFILE === 'A' ? 'B' : 'A'}</b>，就是另一个人。`;
    else if (!('documentPictureInPicture' in window)) hint.innerHTML = '这个浏览器不能把窗户放到桌面上，会先开在网页里。<br>用电脑上的 Chrome 或 Edge 打开，或者下载桌面版。';
    this.render(true);
  },
  async openWindow() {
    if (this.shown) { try { if (this.pip) this.pip.focus(); } catch (e) {} return; }
    const sz = sceneSize(this.settings ? this.settings.size : 1);
    if (!PROFILE && 'documentPictureInPicture' in window) {
      try { const pip = await window.documentPictureInPicture.requestWindow({ width: sz.w, height: sz.h }); await this.mountPip(pip); return; }
      catch (e) { console.warn('桌面浮窗没打开，改用网页里的小窗', e); }
    }
    this.mountFloat(sz.w);
  },
  async mountPip(pip) {
    this.pip = pip; this.mode = 'pip'; const d = pip.document; d.title = '开窗';
    const link = d.createElement('link'); link.rel = 'stylesheet'; link.href = abs('css/kc.css');
    const ready = new Promise(r => { link.onload = r; link.onerror = r; setTimeout(r, 2500); });
    d.head.appendChild(link);
    const host = d.createElement('div'); host.className = 'kc-win'; d.body.appendChild(host);
    await ready;
    this.scene = new Scene(host, pip); this.cornerView = new CornerView(d.body, pip); this.shown = true; this.touch();
    pip.addEventListener('pagehide', () => this.onWindowGone());
    ['pointermove', 'pointerdown', 'keydown'].forEach(ev => d.addEventListener(ev, () => this.touch(), { passive: true }));
    this.afterMount();
  },
  mountFloat(w) {
    const box = document.createElement('div'); box.className = 'kc-float'; box.style.width = w + 'px';
    box.innerHTML = '<div class="kc-float-bar">按住这里拖动</div><div class="kc-float-body"></div>';
    document.body.appendChild(box); this.floatEl = box; this.mode = 'float';
    const bar = box.querySelector('.kc-float-bar'); let d = null;
    bar.addEventListener('pointerdown', e => { const r = box.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; bar.setPointerCapture(e.pointerId); });
    bar.addEventListener('pointermove', e => { if (!d) return; Object.assign(box.style, { left: clamp(e.clientX - d.dx, 0, innerWidth - 80) + 'px', top: clamp(e.clientY - d.dy, 0, innerHeight - 30) + 'px', right: 'auto', bottom: 'auto' }); });
    bar.addEventListener('pointerup', () => { d = null; });
    this.scene = new Scene(box.querySelector('.kc-float-body'), window); this.cornerView = new CornerView(box, window); this.shown = true; this.touch();
    this.afterMount();
  },
  onWindowGone() {
    if (this.scene) this.scene.destroy();
    if (this.floatEl) { this.floatEl.remove(); this.floatEl = null; }
    this.scene = null; this.cornerView = null; this.pip = null; this.mode = IS_APP ? 'app' : 'web';
    this.shown = false; this.corner = false; this.visit = null; this.onboarding = false;
    Sync.presence(); if (Care.update()) this.onCare(); this.render(true);
  },

  /* ---------- 窗户挂好之后 ---------- */
  afterMount() {
    const s = this.scene; s.sky.setItems(Mail.items); this.render(true);
    if (!this.settings) { this.onboard(); return; }
    Care.update(); s.root.classList.add('gone');
    s.welcome({ pos: Care.view().pos }).then(() => { this.onCare(); this.afterArrive(); this.hintOnce(); });
    Sync.presence(); setTimeout(() => this.sendEnter(), 2500);
  },
  styleGrid(cur) {
    return `<div class="kc-styles">${Object.entries(CONFIG.styles).map(([k, v]) => `<button data-style="${k}" class="${cur === k ? 'on' : ''}" title="${esc(v.name)}"><img src="${abs('assets/thumbs/room-' + k + '-day.jpg')}" alt=""><span>${esc(v.name)}</span></button>`).join('')}</div>`;
  },
  onboard() {
    this.onboarding = true; const s = this.scene;
    s.snap(false); s.root.classList.remove('gone');
    let style = 'cozy';
    s.openCard({
      from: s.plates.me, cls: 'kc-onb', closable: false, html: `
      <h2>挂上门牌</h2>
      <p class="lead">门后是你们俩的小房间：左边一半归你，右边一半归 TA，谁和${esc(NAME())}互动，它就陪在谁身边。</p>
      <div class="kc-sec">
        <div class="kc-field"><label>你的称呼</label><input class="kc-in" id="o-nick" maxlength="10" placeholder="TA 会看到这个名字"></div>
        <div class="kc-times"><span>每天大约</span><input class="kc-in" type="time" id="o-sleep" value="23:30"><span>睡，</span><input class="kc-in" type="time" id="o-wake" value="07:30"><span>起</span></div>
        <div class="kc-field"><label>暗号</label><input class="kc-in" id="o-pw" maxlength="40" placeholder="和 TA 约好的一句话（可以之后再填）" autocomplete="off"></div>
      </div>
      <div class="kc-sec"><h3>🛋️ 你那一半房间的样子 <small>之后也能换</small></h3>${this.styleGrid(style)}</div>
      <button class="kc-big" id="o-go">推开门</button>`,
      onMount: inner => {
        const $ = id => inner.querySelector('#' + id);
        try {   // 用过上一版的话，把称呼和作息带过来
          const old = JSON.parse(localStorage.getItem('kaichuang3_' + (PROFILE ? 'p' + PROFILE : 'main') + '_settings') || 'null');
          if (old) { if (old.nick) $('o-nick').value = String(old.nick).slice(0, 10); if (old.sleep) $('o-sleep').value = old.sleep; if (old.wake) $('o-wake').value = old.wake; }
        } catch (e) {}
        inner.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => {
          style = b.dataset.style; inner.querySelectorAll('[data-style]').forEach(x => x.classList.toggle('on', x === b)); s.setStyles(style, style);
        }));
        setTimeout(() => $('o-nick').focus(), 250);
        $('o-go').addEventListener('click', () => {
          const nick = $('o-nick').value.trim().slice(0, 10), pw = $('o-pw').value.trim();
          if (pw && !nick) { toast('写下你的称呼，TA 才认得出你', 2800, s.doc); $('o-nick').focus(); return; }
          const st = this.defaults(); st.nick = nick; st.sleep = $('o-sleep').value || '23:30'; st.wake = $('o-wake').value || '07:30'; st.style = style;
          this.settings = st; this.saveSettings(); this.touch();
          s.closeCard().then(async () => {
            this.onboarding = false; Care.update(); this.render(true);
            s.moveTo(Care.view().pos, false);
            await s.goto('room', true);
            if (s.ksVisible()) { s.play('wave', 2800); s.say(`你好呀，我是${NAME()}`, 2800); s.hearts(4); }
            this.hintOnce(); Sync.presence();
            if (pw) Sync.beginMeet(pw);
          });
        });
      }
    });
  },
  hintOnce() {
    const s = this.scene; if (!s || Store.get('hintRoom')) return; Store.set('hintRoom', 1);
    setTimeout(() => { if (this.scene === s && !s.cardState && s.alive && s.isOpen && s.dest === 'room') s.showTip(s.spots.letters, '架子上的信、星光瓶都可以点；点你这半边房间，看山会走过来', 5200); }, 4200);
  },
  afterArrive() {
    const s = this.scene, n = Mail.unread(); if (!s || !n) return;
    setTimeout(() => { if (this.scene !== s || !s.ksNear() || s.busy() || s.walking) return; s.play('wave', 2600); s.say(`有 ${n} 件新的哦，在架子上`, 3000); s.hopSpot('letters'); }, 1400);
  },

  /* ---------- 每秒一次 ---------- */
  tick() {
    if (!this.settings) return;
    const now = Date.now(), p = this.isPresent();
    if (p !== this.lastPresent) { this.lastPresent = p; Sync.presence(); }
    if (now - this.lastHb >= CONFIG.sync.heartbeatSeconds * 1000) { this.lastHb = now; Sync.presence(); }
    Focus.tick();
    if (now - this.lastCareAt >= 2000) { this.lastCareAt = now; if (Care.update()) this.onCare(); }
    this.render(); this.life(now);
  },
  life(now) {
    const s = this.scene; if (!s || !this.shown || this.corner || this.onboarding) return;
    if (this.visit && now - Math.max(this.visit.at, s.lastTouch) > CONFIG.visitCloseSeconds * 1000) this.endVisit();
    let line = null, chance = 0;
    if (now - this.lastChatAt > 60000) { this.lastChatAt = now; chance = (CONFIG.chatChance[this.settings.chat] || 0) * 2; line = pick(CONFIG.lines.chat); }
    const r = Care.view().reason, called = /called/.test(r);   // 被叫过来时，打起精神
    if (/focus/.test(r)) s.activity({ laptop: 1 }, 0, null);   // 专注时：抱着小电脑，不说闲话
    else s.activity(this.lateNight() && !called ? CONFIG.lateNight : CONFIG.activities, chance, line);
    if (now - this.lastZ > 2600) { this.lastZ = now; s.zzz(); }
    if (now >= this.bulbAt) {
      this.planBulb();
      if (this.bulbReady() && s.ksVisible() && !s.cardState && !Care.view().doze) s.showBulb(true);
    }
  },
  bulbReady() { return AI.ready() && !!String((this.settings || {}).interests || '').trim(); },
  planBulb(first) { const [a, b] = CONFIG.bulbMinutes; this.bulbAt = Date.now() + (first ? 2 : rand(a, b)) * 60000; },
  onBulb(s) { Know.openBulb(s); },
  render(force) {
    const s = this.scene, v = Care.view(), pn = Sync.partnerName(), unread = Mail.unread(), pend = Mail.pendingOut();
    const p = Sync.partner || {}, me = this.style(), ta = Sync.bind ? (CONFIG.styles[p.style] ? p.style : 'cream') : me;
    const myT = dayPart(this.tz()), taT = dayPart(p.tz || this.tz());
    if (s) {
      s.setNames(this.nick(), pn, !!Sync.bind); s.setMail(unread, pend); s.setPlateGlow(this.plateAttention());
      if (!this.onboarding) s.setStyles(me, ta);
      const shut = !!Sync.bind && !(Sync.online() && p.present);   // TA 不在窗前：TA 那扇门关着
      if (shut !== !!s.taShut) {
        const arrived = !shut && s.taShut !== undefined && this.shown && !this.corner;
        s.setTaDoor(shut, !force); if (s.taShut === shut && arrived) { s.status('🪟', `${pn} 来到窗前`, 'TA 那扇门开了'); s.flash(5000); }
      }
      s.setTimes(myT, taT);
      const t = this.statusText(v); s.status(t[0], t[1], t[2]);
      const nk = Know.unseen(); s.setBadge('books', nk, nk ? `书架 · ${pn} 分享了 ${nk} 个小知识` : '小知识');
      s.glowSpot('books', nk > 0);
      s.glowSpot('diary', Diary.sinceExport() >= 30 && Date.now() - Store.get('exportAt', 0) > 7 * 864e5);
      s.setFocus(Focus.active() ? Focus.mine : null, Focus.theirsActive() ? Focus.theirs : null, pn);
      let gift = null; for (let i = Mail.items.length - 1; i >= 0; i--) { const m = Mail.items[i]; if (m.dir === 'in' && !m.read && (m.type === 'letter' || m.type === 'jar')) { gift = m; break; } }
      s.setGift(gift);
    }
    if (this.corner && this.cornerView) this.cornerView.update(v.doze, unread);
    if (this.preview) {
      const pv = this.preview; pv.setStyles(me, ta); pv.setTimes(myT, taT); pv.setNames(this.nick(), pn, !!Sync.bind);
      if (pv.pos !== v.pos || force) pv.moveTo(v.pos, false); pv.setDoze(v.doze); pv.setAnim(v.doze ? 'doze' : 'idle');
    }
    this.renderHome(v);
    this.trayTip(unread);
  },
  // 状态小卡片：只说看山在哪儿、为什么，不写倒计时
  statusText(v) {
    const ks = NAME(), pn = Sync.partnerName(), p = Sync.partner || {};
    if (!Sync.bind) {
      if (Sync.meetFull) return ['🚪', '这个暗号正被别人用着', '关上门，点门牌，换一个只有你们知道的'];
      if (Sync.meet) return Sync.meetPeer ? ['🚪', '门口来了一个人', Sync.meetMe ? '等 TA 确认' : '关上门，点门牌，看看是不是 TA'] : ['🚪', '在门口等 TA', `暗号「${Sync.meet.hint || ''}」`];
      return ['🐾', `${ks}在陪你`, '关上门，点门牌，挂上你们的暗号'];
    }
    if (!p.tz) return ['🐾', `${ks}在陪你`, `等 ${pn} 打开「开窗」`];
    const on = Sync.online();
    switch (v.reason) {
      case 'called': return ['🐾', `${ks}来你身边啦`, ''];
      case 'focus': return ['⏳', '专注中', `${ks}抱着小电脑陪你`];
      case 'ta-focus': return ['⏳', `${pn} 在专注`, `${ks}在 TA 那边陪着`];
      case 'both-focus': return ['⏳', '你们都在专注', `${ks}抱着小电脑陪你们一起学`];
      case 'ta-called': return ['🪟', `${pn} 叫${ks}过去了`, '点一下就能把它叫回你身边'];
      case 'ta-sleep': return ['🌙', `${pn} 睡着了`, `${ks}守在 TA 门口 · 点你这边叫它过来`];
      case 'me-sleep': return ['🌙', '到你睡觉的时间啦', `${ks}在你这边守着`];
      case 'night': return ['🌙', '你们都睡了', `${ks}在窗边安心打盹`];
      case 'me': return ['🐾', `${ks}在你身边`, `${pn} 不在，TA 的门先关着 · 可以敲敲`];
      case 'ta': return ['🪟', `${ks}在 ${pn} 身边`, ''];
      case 'both': return ['✨', `你和 ${pn} 都在窗前`, `谁和${ks}互动，它就陪在谁身边`];
      default: return ['🐾', on && p.present ? `${ks}在窗边陪着你们` : `${ks}在你身边`, on && p.present ? '' : `${pn} 不在，可以敲敲 TA 的门`];
    }
  },
  plateAttention() { return !!((Sync.meetPeer && !Sync.meetMe) || Sync.meetFull || (!Sync.bind && !Sync.meet && !Store.get('plateSeen'))); },
  renderHome(v) {
    if (IS_APP) return; const el = document.getElementById('h-st'), btn = document.getElementById('h-open'); if (!el) return;
    if (!this.settings) { el.innerHTML = '一扇小窗，一间房，两个人<small>点下面的按钮，挂上你的门牌</small>'; }
    else { const t = this.statusText(v); el.innerHTML = `${esc(t[1])}${t[2] ? `<small>${esc(t[2])}</small>` : ''}`; }
    btn.textContent = this.shown ? '窗户开着' : '开 窗'; btn.classList.toggle('soft', this.shown);
  },
  trayTip(unread) {
    if (!IS_APP) return; const t = unread ? `开窗 · ${unread} 件新的` : '开窗'; if (t === this.trayText) return; this.trayText = t;
    try { TAURI.tray.TrayIcon.getById('kaichuang').then(tr => tr && tr.setTooltip(t)).catch(() => {}); } catch (e) {}
  },

  /* ---------- 看山在房间里走动 ---------- */
  onCare() {
    const v = Care.view(), s = this.scene; this.render();
    if (this.corner && this.cornerView) this.cornerView.update(v.doze, Mail.unread());
    if (!s || this.onboarding) return;
    s.setDoze(v.doze);
    const study = /focus/.test(v.reason);
    if (study !== !!s.studying) { s.studying = study; if (!s.walking && Date.now() >= s.busyUntil) s.setAnim(s.restAnim()); }
    if (s.pos !== v.pos) s.moveTo(v.pos, this.shown && !this.corner).then(() => {
      if (v.reason === 'called' && s.ksVisible() && !s.busy()) { s.play('wave', 2200); s.say(pick(CONFIG.lines.come), 2200); s.hearts(2); }
    });
  },
  summon(s) { Care.summon(); Care.update(); this.onCare(); },
  visitTo(s, dest) { this.visit = { dest, at: Date.now() }; s.lastTouch = Date.now(); return s.goto(dest, true); },
  endVisit() { if (!this.visit) return; this.visit = null; const s = this.scene; if (s) s.goto('room', true); },
  onGem(s, dest) {
    if (dest === 'room') { this.visit = null; s.goto('room', true); return; }
    this.visitTo(s, dest);
  },
  onDoorClick(s, side) {
    if (side === 'r' && Sync.bind) { this.knock(s); return; }   // 右边那扇是 TA 的门：敲一敲
    if (s.busy()) return;
    if (s.isOpen) {                                  // 点开着的门：轻轻关上
      this.visit = null;
      s.goto(s.dest, false).then(() => {
        if (!Store.get('hintPlate')) { Store.set('hintPlate', 1); s.showTip(s.plates.me, '门上挂着你们俩的门牌，点一下可以改设置；转一转把手去别的地方', 5200); }
      });
      return;
    }
    if (s.dest !== 'room') this.visit = { dest: s.dest, at: Date.now() };
    s.goto(s.dest, true).then(() => {
      if (s.dest === 'room' && s.ksNear() && !s.walking && !s.dozing) { s.play('wave', 2400); s.say(pick(['来啦来啦', '我在呢', '嘿嘿，门开啦']), 2400); s.hearts(2); }
    });
    this.sendEnter();
  },
  sendEnter() {
    const now = Date.now(); if (!Sync.bind || !Sync.online() || now - this.enterAt < 10 * 60000) return;
    this.enterAt = now; Sync.send({ k: 'enter' });
  },
  // 点房间：点自己这半边，看山走过来；点 TA 那半边，轻轻敲一敲
  onRoomClick(s, side, pt) {
    if (s.busy()) return;
    if (side === 'me') {
      const v = Care.view();
      if (v.pos === 'me' && v.reason !== 'ta-called') { if (!s.walking && !s.busy()) { s.play('wave', 1800); s.say(pick(['我在呢', '嗯？', '嘿嘿']), 1800); } Care.summon(); return; }
      this.summon(s); this.touch();
      return;
    }
  },
  knock(s) {
    if (!Sync.bind) { s.knockFx(); s.status('🚪', 'TA 那一半还空着', '关上门，点门牌，挂上你们的暗号'); s.flash(4000); return; }
    const now = Date.now(); if (now - this.knockAt < 1500) return;
    s.knockLeaf('r'); if (now - this.knockAt < 3000) return; this.knockAt = now;
    Mail.knock();
    s.status('✊', `敲了敲 ${Sync.partnerName()} 的门`, Sync.online() ? 'TA 会听到的' : 'TA 回来时会知道你来过'); s.flash(4000);
  },
  onKanshanClick(s) {
    if (!s.ksVisible()) return;
    const k = s.ksHead(), v = Care.view(), pn = Sync.partnerName(), now = Date.now();
    s.fx.hearts(k.x, k.y, 4); this.touch();
    if (v.pos !== 'me') this.summon(s);
    // 摸摸头：TA 也会知道（隔一会儿才算一次，免得刷屏）
    if (now - this.patAt > 20000) {
      this.patAt = now; Diary.log('pat', `摸了摸${NAME()}的头`);
      if (Sync.bind && Sync.online()) Sync.send({ k: 'pat' });
    }
    if (s.busy() || s.walking || now < s.busyUntil) return;
    if (v.reason === 'ta-sleep' && v.pos === 'ta') { s.play('wave', 2200); s.say(`嘘…${pn} 睡着了`, 2400); return; }
    if (s.dozing) { s.say('嗯…（揉揉眼睛）', 2000); return; }
    s.play('wave', 2600); s.say(pick(this.lateNight() ? CONFIG.lines.lateClick : CONFIG.lines.click));
  },
  async ask(s, q) {
    const v = Care.view();
    if (v.pos !== 'me') { this.summon(s); await sleep(2500); }
    if (!s.alive) return;
    s.busyUntil = Date.now() + 60000; s.setAnim('idle'); s.say('嗯…让我想想', 60000);
    const r = await AI.ask(q);
    if (!s.alive) return;
    const link = r.zhihu ? { label: `在知乎看看「${r.zhihu}」→`, url: AI.zhihuUrl(r.zhihu) } : null;
    s.play('wave', 2400); s.say(r.reply, clamp([...r.reply].length * 300, 3500, 12000) + (link ? 6000 : 0), link);
    Diary.log('ask', `问${NAME()}：${q}`, r.reply + (link ? `\n${link.url}` : ''));
    if (r && r.reply && !r.error && typeof Know !== 'undefined') {
      const kItem = {
        id: uid(),
        from: 'me',
        title: [...String(q || '')].slice(0, 18).join('') + ([...String(q || '')].length > 18 ? '…' : ''),
        text: String(r.reply || '').slice(0, 240),
        zhihu: (typeof AI !== 'undefined' && AI.cleanKey) ? AI.cleanKey(r.zhihu || q) : (r.zhihu || ''),
        topic: q,
        ts: Date.now(),
        shared: false,
        love: { me: false, ta: false },
        seen: true
      };
      Know.items.push(kItem);
      Know.save();
      s.openCard({
        from: s.actor,
        cls: 'kc-know-card',
        html: `<h2>${esc(NAME())}的回答</h2><div data-body></div>`,
        onMount: inner => Know.renderOne(s, inner.querySelector('[data-body]'), kItem)
      });
    }
    if (r.hint) setTimeout(() => s.alive && s.showTip(s.isOpen ? s.thinkEl : s.plates.me, r.hint, 4500), 2600);
    if (r.error) console.warn('看山的智慧：', r.error);
    if (r.action && r.action !== 'none') setTimeout(() => this.doAction(s, r.action, r), 1600);
  },
  doAction(s, a, r = {}) {
    if (!s.alive) return;
    switch (a) {
      case 'focus': if (r.min && !Focus.active()) return Focus.start(r.min, ''); return Focus.open(s);
      case 'corner': return this.enterCorner();
      case 'letter': return Mail.openWrite(s);
      case 'jar': return Mail.openJar(s);
      case 'mailbox': return Mail.openBox(s);
      case 'sky': case 'study': case 'roof': return this.visitTo(s, a);
      case 'knock': return this.knock(s);
    }
  },

  /* ---------- 三个圆点 ---------- */
  onRed() { this.closeWindow(); },
  onYellow() { this.enterCorner(); },
  onGreen() { this.cycleSize(); },
  async closeWindow() {
    const s = this.scene; if (!this.shown || this.closing || !s || this.onboarding) return;
    this.closing = true; this.visit = null;
    let line = pick(CONFIG.lines.bye);
    if (IS_APP && !Store.get('closedOnce')) line = /Mac/i.test(navigator.userAgent) ? '我在屏幕顶上的菜单栏里等你' : '我在右下角的小托盘里等你';
    Store.set('closedOnce', 1);
    await s.farewell({ line: s.ksNear() ? line : '' });
    if (IS_APP) { this.shown = false; await AppWin.hide(); Sync.presence(); if (Care.update()) this.onCare(); this.render(); }
    else if (this.pip) { try { this.pip.close(); } catch (e) { this.onWindowGone(); } }
    else this.onWindowGone();
    this.closing = false;
  },
  reopen() {
    const s = this.scene; if (!IS_APP || !s) return;
    if (this.corner) { this.exitCorner(); return; }
    if (this.shown) { AppWin.show(); if (!s.busy()) s.knockFx(); return; }
    this.shown = true; this.touch(); AppWin.show(); Sync.presence();
    Care.update(); s.welcome({ pos: Care.view().pos }).then(() => { this.onCare(); this.afterArrive(); });
    setTimeout(() => this.sendEnter(), 2500);
  },
  cornerFromTray() {
    if (!this.scene) return;
    if (!this.shown) { this.shown = true; this.touch(); AppWin.show(); this.enterCorner(true); }
    else this.enterCorner();
  },
  async enterCorner(skipFarewell) {
    const s = this.scene; if (this.corner || !s || this.onboarding || this.closing) return;
    this.corner = true; this.visit = null; const v = Care.view();
    if (this.mode === 'pip') return this.cornerPip(true);
    if (!skipFarewell) await s.farewell({ line: s.ksNear() ? '我先躲到角落，有事点点我' : '', hop: s.ksNear() });
    s.corner = true; s.placeActor(); s.root.classList.add('hidden');
    if (IS_APP) {
      this.savedPos = await AppWin.outerPos();
      const m = await AppWin.monitor(), S = CONFIG.cornerSize, pad = 2;
      const saved = Store.get('cornerPos', null);
      this.cornerView.setSide(saved ? saved.side : 'r');
      this.cornerView.show(v.doze, Mail.unread());
      await AppWin.size(S, S); await sleep(60);
      const wa0 = m && (m.workArea || { position: m.position, size: m.size });
      if (saved && wa0 && saved.x >= wa0.position.x - 50 && saved.y >= wa0.position.y - 50 && saved.x < wa0.position.x + wa0.size.width && saved.y < wa0.position.y + wa0.size.height) {
        await AppWin.pos(saved.x, saved.y);   // 上次拖到哪儿就回到哪儿
      } else if (m) {   // 按窗口实际的大小贴到右下角（万一系统没让改小，也能看见看山）
        const sf = m.scaleFactor || await AppWin.scale(), wa = m.workArea || { position: m.position, size: m.size };
        const real = await AppWin.innerSize(), rw = real ? real.width : S * sf, rh = real ? real.height : S * sf;
        await AppWin.pos(wa.position.x + wa.size.width - rw - pad * sf, wa.position.y + wa.size.height - rh - pad * sf);
      }
    } else {
      if (this.floatEl) this.floatEl.classList.add('mini');
      this.cornerView.show(v.doze, Mail.unread());
    }
    Sync.presence();
  },
  async exitCorner() {
    const s = this.scene; if (!this.corner || !s) return;
    if (this.mode === 'pip') return this.cornerPip(false);
    this.cornerView.hide();
    if (IS_APP) { const sz = sceneSize(this.settings.size); await AppWin.size(sz.w, sz.h); if (this.savedPos) await AppWin.pos(this.savedPos.x, this.savedPos.y); else AppWin.center(); }
    else if (this.floatEl) this.floatEl.classList.remove('mini');
    this.corner = false; s.corner = false; s.root.classList.remove('hidden'); s.root.classList.add('gone');
    this.touch();
    await s.welcome({ greet: '我回来啦', pos: Care.view().pos }); this.onCare();
  },
  // 浏览器浮窗只能在点击的那一刻改大小，所以不放告别动画，直接变
  cornerPip(on) {
    const p = this.pip, s = this.scene; if (!p || !s) return;
    if (on) {
      try { p.resizeTo(220 + (p.outerWidth - p.innerWidth), 220 + (p.outerHeight - p.innerHeight)); } catch (e) {}
      s.closeCard(true); s.corner = true; s.placeActor(); s.showBulb(false); s.root.classList.add('hidden'); this.cornerView.show(Care.view().doze, Mail.unread());
    } else {
      const sz = sceneSize(this.settings.size);
      try { p.resizeTo(sz.w + (p.outerWidth - p.innerWidth), sz.h + (p.outerHeight - p.innerHeight)); } catch (e) {}
      this.cornerView.hide(); this.corner = false; s.corner = false; s.root.classList.remove('hidden'); s.root.classList.add('gone'); this.touch();
      s.welcome({ greet: '我回来啦', pos: Care.view().pos }).then(() => this.onCare());
    }
  },
  cycleSize() {
    const st = this.settings; if (!st || this.corner) return;
    const prev = st.size; st.size = (prev + 1) % CONFIG.sizes.length; this.saveSettings(); this.applySize(prev);
  },
  applySize(prev) {
    const to = sceneSize(this.settings.size); if (this.corner) return;
    if (IS_APP) this.resizeApp(sceneSize(prev != null ? prev : this.settings.size), to);
    else if (this.pip) { const p = this.pip; try { p.resizeTo(to.w + (p.outerWidth - p.innerWidth), to.h + (p.outerHeight - p.innerHeight)); } catch (e) { console.warn(e); } }
    else if (this.floatEl) this.floatEl.style.width = to.w + 'px';
  },
  async resizeApp(from, to) {
    const pos = await AppWin.outerPos(), sf = await AppWin.scale(), m = await AppWin.monitor();
    if (!pos) { await AppWin.size(to.w, to.h); return; }
    const cx = pos.x + from.w * sf / 2, cy = pos.y + from.h * sf / 2, wa = m && (m.workArea || { position: m.position, size: m.size });
    for (let i = 1; i <= 9; i++) {
      const k = i / 9, e = 1 - Math.pow(1 - k, 3), w = from.w + (to.w - from.w) * e, h = from.h + (to.h - from.h) * e;
      let x = cx - w * sf / 2, y = cy - h * sf / 2;
      if (wa) { x = clamp(x, wa.position.x, wa.position.x + wa.size.width - w * sf); y = clamp(y, wa.position.y, wa.position.y + wa.size.height - h * sf); }
      await AppWin.size(w, h); await AppWin.pos(x, y); await sleep(10);
    }
  },

  /* ---------- 门牌（设置）：关着门时点门上的门牌 ---------- */
  openPlate(s, side) {
    if (!s || !this.settings) return; Store.set('plateSeen', 1);
    s.openCard({ from: s.plates[side] || s.plates.me, cls: 'kc-platecard', html: this.plateHTML(), onMount: inner => {
      this.bindPlate(inner, s);
      if (side === 'ta') { const l = inner.querySelector('#pl-link'); if (l) setTimeout(() => l.scrollIntoView({ block: 'start', behavior: 'smooth' }), 380); }
    } });
  },
  plateOpen() { const i = this.scene && this.scene.cardInner(); return !!(i && i.querySelector('#pl-link')); },
  plateHTML() {
    const st = this.settings, ai = st.ai || {};
    const seg = (k, opts) => `<div class="kc-seg" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(st[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const tzs = CONFIG.timezones.slice(); if (st.tz && !tzs.some(([v]) => v === st.tz)) tzs.push([st.tz, st.tz]);
    return `
      <h2>门牌</h2>
      <p class="lead">你的小窗的设置，改完自动保存<span class="kc-saved">✓ 已保存</span></p>
      <div class="kc-sec"><h3>🏷️ 门牌上的名字</h3>
        <div class="kc-field"><label>你的称呼</label><input class="kc-in" data-k="nick" maxlength="10" value="${esc(st.nick)}" placeholder="TA 会看到这个名字"></div></div>
      <div class="kc-sec"><h3>🛋️ 我这一半的房间</h3>${this.styleGrid(this.style())}<p class="kc-note">左边一半是你的，右边一半由 TA 自己挑。灯会跟着各自那边的时间亮起来。</p></div>
      <div class="kc-sec" id="pl-link">${this.linkHTML()}</div>
      <div class="kc-sec"><h3>🌙 作息与时区</h3>
        <div class="kc-times"><span>每天大约</span><input class="kc-in" type="time" data-k="sleep" value="${esc(st.sleep)}"><span>睡，</span><input class="kc-in" type="time" data-k="wake" value="${esc(st.wake)}"><span>起</span></div>
        <div class="kc-field"><label>所在时区</label><select class="kc-in" data-k="tz">${tzs.map(([v, l]) => `<option value="${esc(v)}" ${(st.tz || '') === v ? 'selected' : ''}>${esc(l)}${v === '' ? `（${esc(systemTz() || '本地')}）` : ''}</option>`).join('')}</select></div>
        <p class="kc-note">你睡着的时候，${esc(NAME())}会在你这边守着；TA 睡着了，它就去 TA 那边守着，替 TA 收着你的信。</p></div>
      <div class="kc-sec"><h3>🪟 窗户</h3>
        <div class="kc-field"><label>大小</label>${seg('size', [[0, '小'], [1, '中'], [2, '大']])}</div>
        <div class="kc-field"><label>${esc(NAME())}说话</label>${seg('chat', [['never', '安静'], ['rarely', '偶尔'], ['often', '话多']])}</div></div>
      <div class="kc-sec"><h3>✨ ${esc(NAME())}的智慧 <small>可选</small></h3>
        <p>填上 AI 的密钥，${esc(NAME())}就能回答你的问题（知识类的问题会附上知乎链接），还能把一句话调成一瓶星光。你问它的话只有你看得到。</p>
        <div class="kc-field"><label>密钥</label><input class="kc-in" type="password" data-k="ai.key" value="${esc(ai.key || '')}" placeholder="sk- 开头的一串字符" autocomplete="off"></div>
        <div class="kc-field" style="align-items:flex-start"><label>我的收藏</label><textarea class="kc-interests" data-k="interests" maxlength="1500" placeholder="你在知乎收藏的话题或文章标题，一行一个">${esc(st.interests || '')}</textarea></div>
        <p class="kc-note">${esc(NAME())}会根据「我的收藏」，时不时在头上冒出一个小灯泡，送你一个小知识。你可以分享给 TA。</p>
        <details class="kc-more"><summary>换别的 AI 服务</summary>
          <div class="kc-field"><label>服务地址</label><input class="kc-in" data-k="ai.url" value="${esc(ai.url || '')}" placeholder="${esc(CONFIG.ai.url)}"></div>
          <div class="kc-field"><label>模型</label><input class="kc-in" data-k="ai.model" value="${esc(ai.model || '')}" placeholder="${esc(CONFIG.ai.model)}"></div>
          <p class="kc-note">支持和 OpenAI 一样格式的服务，地址填到 /chat/completions 为止。</p></details>
        <label class="kc-dev-row" style="margin-top:.4em"><input type="checkbox" data-k="aiShare" ${st.aiShare ? 'checked' : ''}><div class="kc-dev-txt"><b>把我的 API 共享给 TA</b><span>开启后，TA 收到通知可以选择接受使用，也可以随时拒绝并改用自己的。</span></div></label>
        <div id="pl-ai-share-box"></div>
        <div class="kc-row" style="margin-top:.5em"><button class="kc-btn" id="pl-ai-test">让${esc(NAME())}试一试</button><button class="kc-btn" id="pl-bulb">现在就冒个灯泡</button></div>
        <p class="kc-note" id="pl-ai-msg">默认用 DeepSeek：在 platform.deepseek.com 注册，进「API keys」创建一个密钥，粘贴到上面。密钥只存在这台电脑上。</p></div>
      <div class="kc-sec"><h3>📔 日记本</h3><p>屋顶天台的桌上有一本日记，记着你们之间的点点滴滴。可以定期导出一份，放进你的笔记里。</p>
        <div class="kc-row" style="margin-top:.5em"><button class="kc-btn" id="pl-export">导出日记</button></div></div>
      <div class="kc-sec"><h3>🛠️ 开发者选项 <small>试验中</small></h3>
        ${IS_APP ? `<label class="kc-dev-row"><input type="checkbox" data-k="devSee" ${st.devSee ? 'checked' : ''}><div><b>看穿窗户</b><span>鼠标在窗户上停住不动一会儿，鼠标周围会慢慢变透明，能看到也能点到后面的网页和文件；鼠标移出窗户就恢复。</span></div></label>
        <label class="kc-dev-row"><input type="checkbox" data-k="devTop" ${st.devTop !== false ? 'checked' : ''}><div><b>总在最上面</b><span>关掉后，窗户会像普通窗口一样，可以被别的窗口盖住。</span></div></label>`
        : '<p class="kc-note">「看穿窗户」和「总在最上面」只有桌面版能用。</p>'}</div>
      <div class="kc-sec"><h3>🧹 重新开始</h3><p>清除这扇窗的全部记忆：门牌、信、日记、设置。</p>
        <div class="kc-row" style="margin-top:.5em"><button class="kc-btn warn" id="pl-clear">清除所有数据</button></div></div>`;
  },
  linkHTML() {
    const pn = Sync.partnerName();
    if (Sync.bind) {
      const p = Sync.partner || {}, on = Sync.online(), pend = Mail.pendingOut();
      return `<h3>🚪 和 ${esc(pn)} 的门</h3>
        <p><span class="kc-dot ${on ? 'on' : ''}"></span>${on ? (p.present ? `${esc(pn)}正在窗前` : `${esc(pn)}在线，没在窗前`) : `${esc(pn)}现在不在线`}${p.tz ? ` · TA 那边 ${hhmm(localMinutes(p.tz))}` : ''}</p>
        <p class="kc-note"><span id="pl-st">${esc(Sync.status)}</span>${pend ? ` · 还有 ${pend} 件东西在路上` : ''}</p>
        <p class="kc-note">这扇门只认你们两台电脑。别人就算用了同样的暗号，也进不来。右边那一半房间就是 TA 的。</p>
        <div class="kc-row" style="margin-top:.5em"><button class="kc-btn warn" id="pl-unbind">拆下门牌（断开）</button></div>`;
    }
    const pw = `<div class="kc-field"><input class="kc-in" id="pl-pw" maxlength="40" placeholder="你们约好的一句话" autocomplete="off"><button class="kc-btn pri" id="pl-go" style="flex:none">去门口</button></div>`;
    if (Sync.meetFull) return `<h3>🚪 和 TA 的门</h3><p>这个暗号正被别人用着。换一个只有你们知道的吧，比如你们第一次见面的地方。</p>${pw}`;
    if (Sync.meet) {
      if (Sync.meetPeer) {
        const nm = Sync.meetPeer.nick || '（没写名字）';
        if (Sync.meetMe) return `<h3>🚪 门口</h3><div class="kc-meet"><div class="name">${esc(nm)}</div><p>等 TA 也点「是 TA」<span class="kc-wait"><i></i><i></i><i></i></span></p></div><button class="kc-btn full" id="pl-cancel">不等了</button>`;
        return `<h3>🚪 门口来了一个人</h3><div class="kc-meet"><p>用同一个暗号来的是</p><div class="name">${esc(nm)}</div><p>是 TA 吗？</p></div><div class="kc-row"><button class="kc-btn pri" id="pl-yes">是 TA</button><button class="kc-btn" id="pl-no">不是</button></div>`;
      }
      return `<h3>🚪 在门口等 TA</h3><p>暗号「${esc(Sync.meet.hint || '')}」<span class="kc-wait"><i></i><i></i><i></i></span></p>
        <p class="kc-note"><span id="pl-st">${esc(Sync.status)}</span></p>
        <p class="kc-note">让 TA 打开「开窗」，在门牌里输入同一个暗号。两边都确认是彼此后，门就只认你们俩。</p>
        <div class="kc-row" style="margin-top:.5em"><button class="kc-btn" id="pl-cancel">不等了</button></div>`;
    }
    return `<h3>🚪 和 TA 的门</h3><p>两个人输入同一个暗号，会在门口碰面。确认是彼此之后，这间房就只认你们俩 —— 右边一半归 TA，别人用同样的暗号也进不来。</p>${pw}
      ${PROFILE ? `<p class="kc-note">本地测试：另开一个标签页，网址末尾改成 ?as=${PROFILE === 'A' ? 'B' : 'A'}，输入同一个暗号。</p>` : ''}`;
  },
  bindPlate(inner, s) {
    inner.querySelectorAll('[data-k]').forEach(el => {
      if (el.classList.contains('kc-seg')) {
        el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
          this.setSetting(el.dataset.k, el.dataset.k === 'size' ? +b.dataset.v : b.dataset.v, inner);
        }));
        return;
      }
      const ev = (el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'time') ? 'change' : 'input';
      el.addEventListener(ev, () => this.setSetting(el.dataset.k, el.type === 'checkbox' ? el.checked : el.value, inner));
    });
    inner.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => {
      inner.querySelectorAll('[data-style]').forEach(x => x.classList.toggle('on', x === b)); this.setSetting('style', b.dataset.style, inner);
    }));
    this.bindLink(inner.querySelector('#pl-link'), s);
    const shareBox = inner.querySelector('#pl-ai-share-box');
    if (shareBox) {
      const stNow = this.settings || {};
      if (this.pendingAiShare) {
        const p = this.pendingAiShare;
        shareBox.innerHTML = `<div class="kc-note" style="margin-top:.4em"><b>${esc(p.nick || Sync.partnerName())} 共享了 API（${esc(p.model || CONFIG.ai.model)}）</b></div><div class="kc-row" style="margin-top:.35em"><button class="kc-btn pri" id="pl-ai-accept">接受并使用</button><button class="kc-btn" id="pl-ai-reject">不用，用自己的</button></div>`;
        shareBox.querySelector('#pl-ai-accept').addEventListener('click', () => { this.acceptSharedAi(s); this.openPlate(s, 'me'); });
        shareBox.querySelector('#pl-ai-reject').addEventListener('click', () => { this.rejectSharedAi(s); this.openPlate(s, 'me'); });
      } else if (stNow.aiFromTa) {
        shareBox.innerHTML = `<div class="kc-row" style="margin-top:.4em"><span class="kc-note">当前正在使用 ${esc(Sync.partnerName())} 共享的 API</span><button class="kc-btn" id="pl-ai-own">切回我自己的</button></div>`;
        shareBox.querySelector('#pl-ai-own').addEventListener('click', () => { this.rejectSharedAi(s); this.openPlate(s, 'me'); });
      }
    }
    inner.querySelector('#pl-ai-test').addEventListener('click', () => {
      const msg = inner.querySelector('#pl-ai-msg'), btn = inner.querySelector('#pl-ai-test');
      if (!AI.ready()) { msg.textContent = '先填上密钥哦。'; return; }
      btn.disabled = true; msg.textContent = `${NAME()}正在想…`;
      AI.test().then(t => { msg.textContent = `${NAME()}说：「${t}」—— 连上啦！`; }).catch(e => { msg.textContent = '没连上：' + (e.message || e); }).finally(() => { btn.disabled = false; });
    });
    inner.querySelector('#pl-bulb').addEventListener('click', () => {
      const msg = inner.querySelector('#pl-ai-msg');
      if (!this.bulbReady()) { msg.textContent = '要先填上密钥和「我的收藏」哦。'; return; }
      s.closeCard().then(() => { if (!s.isOpen) s.goto(s.dest, true); s.showBulb(true); });
    });
    inner.querySelector('#pl-export').addEventListener('click', e => Diary.export(s, e.currentTarget));
    inner.querySelector('#pl-clear').addEventListener('click', e => this.confirmBtn(e.currentTarget, '再点一次，全部清除', () => {
      if (Sync.bind) Sync.unbind(true);
      setTimeout(() => { Store.clearAll(); location.reload(); }, 700);
    }));
  },
  bindLink(sec, s) {
    if (!sec) return; const $ = id => sec.querySelector('#' + id);
    const go = () => {
      const pw = ($('pl-pw').value || '').trim();
      if ([...pw].length < 2) { toast('暗号至少两个字', 2400, s.doc); return; }
      if (!this.nick()) { toast('先在上面写下你的称呼，TA 才认得出你', 3000, s.doc); return; }
      Sync.beginMeet(pw);
    };
    if ($('pl-go')) { $('pl-go').addEventListener('click', go); $('pl-pw').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) go(); }); }
    if ($('pl-cancel')) $('pl-cancel').addEventListener('click', () => Sync.cancelMeet());
    if ($('pl-yes')) $('pl-yes').addEventListener('click', () => Sync.confirmMeet(true));
    if ($('pl-no')) $('pl-no').addEventListener('click', () => Sync.confirmMeet(false));
    if ($('pl-unbind')) $('pl-unbind').addEventListener('click', e => this.confirmBtn(e.currentTarget, '再点一次，确定拆下', () => Sync.unbind(true)));
  },
  renderLink() {
    const s = this.scene, inner = s && s.cardInner(), sec = inner && inner.querySelector('#pl-link'); if (!sec) return;
    const pw = sec.querySelector('#pl-pw'), keep = pw ? pw.value : '', focused = pw && s.doc.activeElement === pw;
    sec.innerHTML = this.linkHTML(); this.bindLink(sec, s);
    const npw = sec.querySelector('#pl-pw'); if (npw) { npw.value = keep; if (focused) npw.focus(); }
  },
  confirmBtn(btn, label, fn) {
    if (btn.dataset.armed) { fn(); return; }
    btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = label;
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3500);
  },
  setSetting(k, v, inner) {
    const st = this.settings, prevSize = st.size, hadInterests = !!String(st.interests || '').trim();
    if (k.startsWith('ai.')) { st.ai = Object.assign({}, st.ai); st.ai[k.slice(3)] = String(v).trim(); }
    else if (k === 'nick') st.nick = String(v).trim().slice(0, 10);
    else if (k === 'interests') st.interests = String(v).slice(0, 1500);
    else if (k === 'style') st.style = CONFIG.styles[v] ? v : 'cozy';
    else st[k] = v;
    this.saveSettings();
    if (k === 'size' && v !== prevSize) this.applySize(prevSize);
    if (k === 'interests' && !hadInterests && String(st.interests).trim()) this.planBulb(true);
    if (k === 'devTop') AppWin.top(v !== false);
    if (k === 'devSee' && v) toast('关上设置后，把鼠标停在窗户上不动试试', 3200, this.scene && this.scene.doc);
    if (['nick', 'sleep', 'wake', 'tz', 'style'].includes(k)) { Sync.presence(); if (Care.update()) this.onCare(); }
    this.render();
    const sv = inner && inner.querySelector('.kc-saved'); if (sv) { sv.classList.add('show'); clearTimeout(this.savedT); this.savedT = setTimeout(() => sv.classList.remove('show'), 1400); }
  
    if (k === 'aiShare' && v) this.pushAiShare(true);
    if ((k === 'ai.key' || k === 'ai.url' || k === 'ai.model')) {
      const cur = (this.settings && this.settings.ai) || {};
      this.settings.myAi = { key: cur.key || '', url: cur.url || '', model: cur.model || '' };
      this.settings.aiFromTa = false;
      Store.set('settings', this.settings);
      if (this.settings.aiShare) this.pushAiShare(true);
    }
  },

  /* ---------- 打开链接、保存文件 ---------- */
  openLink(url) {
    if (!/^https:\/\//i.test(String(url || ''))) return;
    if (IS_APP) {
      try { const o = TAURI.opener; if (o && o.openUrl) { o.openUrl(url).catch(e => console.warn('打不开链接', e)); return; } } catch (e) {}
    }
    try { window.open(url, '_blank', 'noopener'); } catch (e) {}
  },
  async saveFile(name, content) {
    if (IS_APP && TAURI.core && TAURI.core.invoke) return await TAURI.core.invoke('save_export', { name, content });
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    return '';
  },

  /* ---------- 网络那边来的消息 ---------- */
  onNetStatus() {
    const s = this.scene, i = s && s.cardInner(), el = i && i.querySelector('#pl-st'); if (el) el.textContent = Sync.status;
  },
  onNetChange() { this.render(true); if (this.plateOpen()) this.renderLink(); },
  onMeetFound() {
    const s = this.scene; this.render(true);
    if (!s || !this.shown || this.corner || this.onboarding) return;
    if (this.plateOpen()) this.renderLink(); else if (!s.cardState) this.openPlate(s, 'ta');
    if (s.ksNear() && !s.walking) s.say('门口好像来人了', 2600);
  },
  onBound() {
    Care.reset(); Care.update(); Diary.log('bind', `和 ${Sync.partnerName()} 挂上了同一块门牌`);
    const s = this.scene; this.render(true); if (this.plateOpen()) this.renderLink();
    if (s && this.shown && !this.corner) {
      const r = s.isOpen && s.dest === 'room' ? s.taPoint() : s.rel(s.plates.ta); s.fx.sparks(r.x, r.y, 22, '#CFE3FF'); s.fx.hearts(r.x, r.y, 4);
      if (s.ksNear() && !s.walking) { s.play('wave', 3200); s.say('右边这一半，以后是 TA 的啦', 3400); s.hearts(5); }
      else { s.status('🚪', '门牌挂好了', `右边这一半，以后是 ${Sync.partnerName()} 的`); s.flash(5000); }
    }
    this.onCare();
  },
  onUnbound() {
    Care.reset(); this.visit = null; this.render(true); if (this.plateOpen()) this.renderLink();
    Care.update(); this.onCare();
  },
  onPartnerPresence() {
    if (Care.update()) this.onCare();
    this.render();
    if (this.plateOpen() && Sync.bind) this.renderLink();
  },
  onNear() { Care.update(); this.onCare(); },
  onPat() {
    const pn = Sync.partnerName(), s = this.scene;
    Diary.log('pat', `${pn} 摸了摸${NAME()}的头`, '', Date.now(), 'ta');
    if (s && this.shown && !this.corner) s.patted(pn); else if (this.corner && this.cornerView) this.cornerView.knocked();
  },
  onEnter() {
    const pn = Sync.partnerName(), s = this.scene;
    Diary.log('enter', `${pn} 来到窗前`, '', Date.now(), 'ta');
  },
  onDelivered(id) { Mail.delivered(id); },

  pushAiShare(force = false) {
    const st = this.settings || {};
    if (!st.aiShare && !force) return;
    const ai = st.ai || {};
    if (!Sync.bind || !(ai.key && String(ai.key).trim())) return;
    Sync.post('ai-share', {
      key: String(ai.key).trim(),
      url: String(ai.url || CONFIG.ai.url).trim(),
      model: String(ai.model || CONFIG.ai.model).trim(),
      nick: this.nick()
    });
  },
  acceptSharedAi(s) {
    const p = this.pendingAiShare;
    if (!p || !p.key) return;
    const cur = (this.settings && this.settings.ai) || {};
    if (!this.settings.aiFromTa && (cur.key || cur.url || cur.model)) {
      this.setSetting('myAi', { key: cur.key || '', url: cur.url || '', model: cur.model || '' });
    }
    this.setSetting('ai', { key: p.key, url: p.url || CONFIG.ai.url, model: p.model || CONFIG.ai.model });
    this.setSetting('aiFromTa', true);
    this.pendingAiShare = null;
    if (s && s.doc) toast(`已启用 ${p.nick || Sync.partnerName()} 共享的 API`, 2600, s.doc);
    this.render();
  },
  rejectSharedAi(s) {
    const pn = (this.pendingAiShare && this.pendingAiShare.nick) || Sync.partnerName();
    this.pendingAiShare = null;
    if (this.settings && this.settings.aiFromTa) {
      const own = this.settings.myAi || { key: '', url: '', model: '' };
      this.setSetting('ai', { key: own.key || '', url: own.url || '', model: own.model || '' });
      this.setSetting('aiFromTa', false);
      if (s && s.doc) toast('已切回你自己的 API 设置', 2600, s.doc);
    } else if (s && s.doc) {
      toast(`已婉拒 ${pn} 的 API 共享，继续用你自己的`, 2600, s.doc);
    }
    this.render();
  },
  openAiShareCard(s) {
    const target = s || this.scene;
    const p = this.pendingAiShare;
    if (!target || !p) return;
    target.openCard({
      from: target.plates && target.plates.me,
      cls: 'kc-know-card',
      html: `
        <h2>${esc(p.nick || Sync.partnerName())} 共享了 API</h2>
        <p class="big">对方想把自己的 AI 服务分享给你（模型：${esc(p.model || CONFIG.ai.model)}）。你可以接受直接使用，也可以不接受、继续用自己的。</p>
        <div class="kc-row" style="margin-top:.8em">
          <button class="kc-btn pri" data-accept>接受并使用</button>
          <button class="kc-btn" data-reject>不用，我用自己的</button>
        </div>`,
      onMount: inner => {
        inner.querySelector('[data-accept]').addEventListener('click', () => { this.acceptSharedAi(target); target.closeCard(); });
        inner.querySelector('[data-reject]').addEventListener('click', () => { this.rejectSharedAi(target); target.closeCard(); });
      }
    });
  },

  onRemote(env) {
    const s = this.scene, pn = String((env.payload && env.payload.nick) || Sync.partnerName()).slice(0, 10), fresh = Date.now() - (+env.ts || 0) < 90000;
    if (env.type === 'ai-share') {
      const pl = env.payload || {};
      if (pl.key) {
        this.pendingAiShare = { key: String(pl.key).trim(), url: String(pl.url || CONFIG.ai.url).trim(), model: String(pl.model || CONFIG.ai.model).trim(), nick: pn, ts: +env.ts || Date.now() };
        const doc = (s && s.doc) || (this.cornerView && this.cornerView.doc) || document;
        toast(`${pn} 共享了 AI API，可在门牌设置中选择接受或用自己的`, 4200, doc);
        if (s && this.shown && !this.corner && !this.onboarding) {
          s.status('✨', `${pn} 共享了 API`, '点门牌设置可接受或用自己的');
          s.flash(5000);
        }
        this.render();
      }
      return;
    }
    if (env.type === 'unbind') {
      Sync.unbind(false);
      if (s && this.shown) { s.status('🚪', `${pn} 拆下了门牌`, '你们的门暂时断开了'); s.flash(6000); }
      return;
    }
    const kind = (env.type === 'know' || env.type === 'react') ? Know.receive(env) : Mail.receive(env);
    const live = s && this.shown && !this.corner && !this.onboarding;
    if (kind === 'knock' && fresh) {
      if (live) { s.knocked(pn); Mail.seeLastKnock(); }
      else if (this.corner && this.cornerView) this.cornerView.knocked();
    }
    if ((kind === 'letter' || kind === 'jar' || kind === 'know') && live) s.mailArrived(pn, kind);
    if (kind === 'react' && live) { s.status('❤️', `${pn} 喜欢你分享的小知识`, '去小书房的书架看看'); s.flash(5000); const p = s.taPoint(); s.fx.hearts(p.x, p.y, 4); }
    if (kind && kind !== 'read' && this.corner && this.cornerView) this.cornerView.knocked();
    this.render();
  },
  onMailChange() {
    const s = this.scene;
    if (s) { s.sky.setItems(Mail.items); s.setMail(Mail.unread(), Mail.pendingOut()); Mail.renderBox(s); }
    if (this.preview) this.preview.sky.setItems(Mail.items);
    this.render();
  },
  /* ---------- 专注时钟 ---------- */
  onFocusChange(started, info = {}) {
    Care.update(); this.onCare(); this.render();
    const s = this.scene; if (!s || !this.shown || this.corner) return;
    if (started) {
      const c = s.spots.clock && s.dest === 'study' ? s.rel(s.spots.clock) : s.rel(s.focusEls.me); s.fx.sparks(c.x, c.y, 12, '#F2A65A');
      setTimeout(() => { if (s.alive && s.ksVisible() && !s.busy()) { s.play('laptop', 2800); s.say(pick(['好，我陪你，加油', '一起专注吧', '我也学一会儿']), 2800); } }, s.walking ? 2600 : 300);
    } else {
      s.studying = false; if (!s.walking) s.setAnim(s.restAnim());   // 先合上电脑站起来，站好了再欢呼
      setTimeout(() => {
        if (!s.alive) return;
        if (s.ksVisible() && !s.busy()) { s.play('wave', 3200); s.say(info.early ? '休息一下也好' : `专注完成 ${info.min} 分钟！休息一下吧`, 3400); s.hearts(5); }
        else { s.status('⏳', info.early ? '专注结束了' : `专注完成 ${info.min} 分钟`, '起来走走，喝口水'); s.flash(6000); }
      }, s.walking ? 2600 : s.standing() + 150);
    }
  },
  onTheirFocus() {
    const s = this.scene, pn = Sync.partnerName(), t = Focus.theirs || {};
    Care.update(); this.onCare();
    if (s && this.shown && !this.corner && !this.onboarding) { s.status('⏳', `${pn} 开始专注了`, t.topic ? `在${t.topic}` : '小书房的时钟可以一起'); s.flash(6000); }
  },
  onTheirFocusDone(d) {
    const s = this.scene, pn = Sync.partnerName(), min = clamp(+d.min || 0, 1, 300), topic = String(d.topic || '').slice(0, 20);
    Focus.theirs = null; Focus.wasTheirs = false;
    Diary.log('focus', d.early ? `${pn} 专注了 ${min} 分钟` : `${pn} 专注完成 ${min} 分钟`, topic, Date.now(), 'ta');
    Care.update(); this.onCare(); this.render();
    if (s && this.shown && !this.corner && !this.onboarding) {
      s.status('⏳', d.early ? `${pn} 专注了 ${min} 分钟` : `${pn} 专注完成 ${min} 分钟`, '摸摸看山的头，TA 会看到'); s.flash(6000);
      const p = s.taPoint(); s.fx.sparks(p.x, p.y, 14, '#F2A65A');
    }
  },
  onKnowChange() { const s = this.scene; this.render(); if (s && s.cardInner() && s.cardInner().querySelector('.kc-know')) Know.renderShelf(s); }
};

App.init();

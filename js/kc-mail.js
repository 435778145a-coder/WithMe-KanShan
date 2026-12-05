'use strict';
/* =====================================================================
   开窗 · 信
   · 写信：写好，信会飞到 TA 那一半房间。TA 在线就马上送到；不在线就先放在你这边，等两边都开着窗时再送
   · 收信：你那一半房间架子上的信会亮起来。点开，点一下火漆，把信拆开
   · 敲一敲、星光瓶也会留在这里；所有的信还会变成"我们的星空"里的星星
   · 这些都只存在你们自己的电脑上
   ===================================================================== */
const Mail = {
  items: [], tab: 'in',

  init() { this.items = Store.get('mail', []); },
  save() { this.items = this.items.slice(-300); Store.set('mail', this.items); App.onMailChange(); },
  get(id) { return this.items.find(m => m.id === id); },
  unread() { return this.items.filter(m => m.dir === 'in' && !m.read).length; },
  pendingOut() { return this.items.filter(m => m.dir === 'out' && m.status === 'sending').length; },
  lastLetter() { for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i].type === 'letter') return this.items[i]; return null; },
  preview(t, n = 16) { const a = [...String(t || '').replace(/\s+/g, ' ')]; return a.slice(0, n).join('') + (a.length > n ? '…' : ''); },
  statusText(m) { return m.status === 'read' ? 'TA 已拆开 ✓' : m.status === 'sent' ? '已送到' : '在路上…'; },
  seal(c) { return CONFIG.seals.includes(c) ? c : CONFIG.seals[0]; },

  /* ---------- 寄出 / 收到 ---------- */
  sendLetter(text, seal) {
    const t = String(text || '').trim().slice(0, CONFIG.letterMax); if (!t || !Sync.bind) return null;
    const s = this.seal(seal), id = Sync.post('letter', { text: t, seal: s, nick: App.nick() });
    this.items.push({ id, dir: 'out', type: 'letter', text: t, seal: s, nick: Sync.partnerName(), ts: Date.now(), status: 'sending', read: true });
    Diary.log('letter', `写了一封信给 ${Sync.partnerName()}`, t);
    this.save(); return id;
  },
  sendJar(recipe) {
    if (!Sync.bind) return null; const r = sanitizeRecipe(recipe), id = Sync.post('jar', { recipe: r, nick: App.nick() });
    this.items.push({ id, dir: 'out', type: 'jar', recipe: r, text: r.caption, nick: Sync.partnerName(), ts: Date.now(), status: 'sending', read: true });
    Diary.log('jar', `寄给 ${Sync.partnerName()} 一瓶「${r.name}」`, r.caption);
    this.save(); return id;
  },
  knock() { if (!Sync.bind) return; Sync.post('knock', { nick: App.nick() }); Diary.log('knock', `敲了敲 ${Sync.partnerName()} 那边`); },
  delivered(id) { const m = this.get(id); if (m && m.status === 'sending') { m.status = 'sent'; m.at = Date.now(); this.save(); } },
  receive(env) {
    const p = env.payload || {}, nick = String(p.nick || Sync.partnerName()).slice(0, 10), ts = +env.ts || Date.now();
    switch (env.type) {
      case 'letter':
        this.items.push({ id: env.id, dir: 'in', type: 'letter', text: String(p.text || '').slice(0, CONFIG.letterMax), seal: this.seal(p.seal), nick, ts, got: Date.now(), read: false });
        Diary.log('letter', `收到 ${nick} 的信`, String(p.text || '').slice(0, CONFIG.letterMax), ts, 'ta');
        this.save(); return 'letter';
      case 'jar': {
        const r = sanitizeRecipe(p.recipe);
        this.items.push({ id: env.id, dir: 'in', type: 'jar', recipe: r, text: r.caption, nick, ts, got: Date.now(), read: false });
        Diary.log('jar', `${nick} 寄来一瓶「${r.name}」`, r.caption, ts, 'ta');
        this.save(); return 'jar';
      }
      case 'knock': {
        const last = [...this.items].reverse().find(m => m.type === 'knock' && m.dir === 'in');
        if (last && !last.read && ts - (last.ts2 || last.ts) < 10 * 60000) { last.count = (last.count || 1) + 1; last.ts2 = ts; }
        else { this.items.push({ id: env.id, dir: 'in', type: 'knock', nick, ts, ts2: ts, count: 1, read: false }); Diary.log('knock', `${nick} 敲了敲`, '', ts, 'ta'); }
        this.save(); return 'knock';
      }
      case 'read': { const m = this.get(String(p.id || '')); if (m && m.dir === 'out') { m.status = 'read'; m.readAt = Date.now(); this.save(); } return 'read'; }
    }
    return null;
  },
  markRead(m) {
    if (!m || m.read || m.dir !== 'in') return;
    m.read = true; m.readAt = Date.now(); this.save();
    if (m.type !== 'knock' && Sync.bind) Sync.post('read', { id: m.id });
  },
  seeKnocks() { let ch = false; this.items.forEach(m => { if (m.type === 'knock' && m.dir === 'in' && !m.read) { m.read = true; ch = true; } }); if (ch) this.save(); },
  seeLastKnock() { const m = [...this.items].reverse().find(x => x.type === 'knock' && x.dir === 'in'); if (m && !m.read) { m.read = true; this.save(); } },

  /* ---------- 信箱卡片 ---------- */
  openBox(s, tab) {
    if (!s) return;
    this.tab = tab || (this.unread() || this.items.some(m => m.dir === 'in') || !this.items.length ? 'in' : 'out');
    s.openCard({
      from: s.spots.letters, cls: 'kc-mailcard', html: `
      <h2>信</h2>
      <div class="kc-tabs"><button data-t="in">收到的</button><button data-t="out">寄出的</button></div>
      <div class="kc-mlist"></div>
      <div class="kc-row" style="margin-top:.8em"><button class="kc-btn pri" data-a="write">写一封信</button><button class="kc-btn" data-a="jar">装一瓶星光</button></div>
      <p class="kc-note" data-note></p>`,
      onMount: inner => {
        inner.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.t; this.renderBox(s); }));
        inner.querySelector('[data-a="write"]').addEventListener('click', () => this.openWrite(s));
        inner.querySelector('[data-a="jar"]').addEventListener('click', () => this.openJar(s));
        this.renderBox(s);
      }
    });
  },
  renderBox(s) {
    const inner = s && s.cardInner(); if (!inner || !inner.querySelector('.kc-mlist')) return;
    const pn = Sync.partnerName(), nIn = this.unread();
    inner.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    inner.querySelector('[data-t="in"]').textContent = nIn ? `收到的 · ${nIn}` : '收到的';
    const list = this.items.filter(m => m.dir === this.tab).slice().reverse().slice(0, 80), box = inner.querySelector('.kc-mlist');
    box.innerHTML = list.length ? list.map(m => this.itemHTML(m)).join('')
      : `<div class="kc-mempty">${this.tab === 'in' ? (Sync.bind ? `还没有收到信。${esc(pn)}写的信会出现在这里。` : '挂上暗号之后，TA 写的信会寄到这里。') : '还没有寄出过信。'}</div>`;
    box.querySelectorAll('.kc-mitem').forEach(el => el.addEventListener('click', () => this.open(s, el.dataset.id)));
    const pend = this.pendingOut();
    inner.querySelector('[data-note]').textContent = !Sync.bind ? '还没挂上暗号：关上门，点门上的门牌，和 TA 连起来。'
      : pend ? `有 ${pend} 件还在路上，等你们都开着窗时就会送到。` : '所有的信也会变成星星：去小书房点星空屏就能看到。';
    if (this.tab === 'in') { clearTimeout(this.knockT); this.knockT = setTimeout(() => this.seeKnocks(), 1500); }
  },
  itemHTML(m) {
    const pn = esc(m.nick || Sync.partnerName()), when = fmtTime(m.ts), isNew = m.dir === 'in' && !m.read;
    let ico, title, small;
    if (m.type === 'letter') {
      ico = `<span class="ico letter" style="--seal:${this.seal(m.seal)}"></span>`;
      if (m.dir === 'in') { title = `${pn} 的信`; small = `${when} · ${m.read ? esc(this.preview(m.text)) : '还没拆开'}`; }
      else { title = `写给 ${pn}`; small = `${when} · ${this.statusText(m)}`; }
    } else if (m.type === 'jar') {
      const nm = esc((m.recipe && m.recipe.name) || '星光'); ico = '<span class="ico jar">✨</span>';
      if (m.dir === 'in') { title = `${pn} 寄来一瓶「${nm}」`; small = `${when} · ${m.read ? esc(this.preview(m.text)) : '还没打开'}`; }
      else { title = `寄给 ${pn} 的「${nm}」`; small = `${when} · ${this.statusText(m)}`; }
    } else {
      ico = '<span class="ico knock">✊</span>'; title = `${pn} 敲了${(m.count || 1) > 1 ? ' ' + m.count + ' 次' : '敲'}门`; small = when + ((m.count || 1) > 1 ? ' 起' : '');
    }
    return `<button class="kc-mitem" data-id="${esc(m.id)}">${ico}<span class="t">${title}<small>${small}</small></span>${isNew ? '<i class="new"></i>' : ''}</button>`;
  },
  open(s, id) {
    const m = this.get(id); if (!m || !s) return;
    if (m.type === 'letter') return this.read(s, m);
    if (m.type === 'jar') return this.uncork(s, m);
    this.markRead(m);
    s.closeCard().then(() => { s.knockFx(s.isOpen && s.dest === 'room' ? s.roomPoint(.8, .5) : null); s.status('✊', `${m.nick || Sync.partnerName()} 敲过`, `${fmtTime(m.ts)}${(m.count || 1) > 1 ? ` 起，一共 ${m.count} 次` : ''}`); s.flash(5000); });
  },

  /* ---------- 拆信 ---------- */
  async read(s, m) {
    await s.closeCard();
    const isIn = m.dir === 'in', fresh = isIn && !m.read, pn = m.nick || Sync.partnerName(), seal = this.seal(m.seal);
    const wrap = s.doc.createElement('div'); wrap.className = 'kc-letter'; wrap.dataset.hit = '';
    wrap.innerHTML = `<div class="kc-env" style="--seal:${seal}"><div class="back"></div><div class="kc-paper">${esc(this.preview(m.text, 40))}</div><div class="body"></div><div class="flap"></div><div class="seal"></div></div><div class="kc-env-hint">${fresh ? '点一下火漆，拆开它' : ''}</div>`;
    s.root.appendChild(wrap); s.root.classList.add('dim'); s.refreshStatus();
    const env = wrap.querySelector('.kc-env'), W = s.root.clientWidth, H = s.root.clientHeight, mb = s.spotPoint('letters');
    env.animate([
      { transform: `translate(${mb.x - W / 2}px, ${mb.y - H / 2}px) scale(.12) rotate(-12deg)`, opacity: 0 },
      { transform: 'translate(0,0) scale(1.04) rotate(2deg)', opacity: 1, offset: .75 },
      { transform: 'none', opacity: 1 }
    ], { duration: 700, easing: 'cubic-bezier(.3,1,.5,1)' });
    let opened = false, closing = false;
    const close = async () => {
      if (closing) return; closing = true;
      const card = wrap.querySelector('.kc-readcard'), r = s.rel(card || env);
      const a = (card || env).animate([{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: 'translate(-50%, -170%) scale(.05)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' });
      env.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
      setTimeout(() => s.alive && s.fx.sparks(r.x, Math.max(10, r.t - 10), 16, '#FFE9A8'), 430);
      await a.finished.catch(() => {}); wrap.remove(); s.root.classList.remove('dim');
      if (isIn && s.ksNear() && !s.walking) { s.play('wave', 2000); s.say(pick(['它变成星空里的一颗星啦', '收好啦', '我也想知道写了什么～']), 2400); }
    };
    const open = async () => {
      if (opened) return; opened = true; wrap.querySelector('.kc-env-hint').textContent = '';
      const sr = s.rel(env.querySelector('.seal')); s.fx.sparks(sr.x, sr.y, 14, seal);
      env.classList.add('opened'); await sleep(750);
      wrap.classList.add('read'); await sleep(820);
      if (isIn) this.markRead(m);
      const got = isIn && m.got && m.got - m.ts > 10 * 60000 ? ` · ${fmtTime(m.got)} 送到` : '';
      const card = s.doc.createElement('div'); card.className = 'kc-readcard'; card.dataset.hit = '';
      card.innerHTML = `<div class="when">${isIn ? `${esc(pn)} 写于 ${fmtTime(m.ts)}${got}` : `写给 ${esc(pn)} · ${fmtTime(m.ts)} · ${this.statusText(m)}`}</div>
        <div class="txt">${esc(m.text)}</div><div class="from">—— ${esc(isIn ? pn : (App.nick() || '我'))}</div><button class="ok">收 好</button>`;
      wrap.appendChild(card); void card.offsetWidth; card.classList.add('show');
      env.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(18%) scale(.92)' }], { duration: 500, fill: 'forwards' });
      card.querySelector('.ok').addEventListener('click', e => { e.stopPropagation(); close(); });
      card.addEventListener('click', e => e.stopPropagation());
    };
    env.addEventListener('click', e => { e.stopPropagation(); open(); });
    wrap.addEventListener('click', () => { if (!opened || wrap.querySelector('.kc-readcard.show')) close(); });
    if (!fresh) setTimeout(open, 560);
  },

  /* ---------- 打开一瓶星光 ---------- */
  async uncork(s, m) {
    await s.closeCard();
    const isIn = m.dir === 'in', W = s.root.clientWidth, H = s.root.clientHeight, src = s.spotPoint(isIn ? 'letters' : 'jar');
    const jar = s.doc.createElement('div'); jar.className = 'kc-openjar'; jar.innerHTML = '<div class="lid"></div><div class="glass"><i></i><i></i><i></i></div>';
    s.root.appendChild(jar);
    await jar.animate([
      { transform: `translate(calc(-50% + ${src.x - W / 2}px), calc(-50% + ${src.y - H / 2}px)) scale(.4)`, opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 1, offset: .7 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }
    ], { duration: 700, easing: 'cubic-bezier(.3,1.2,.5,1)' }).finished.catch(() => {});
    jar.animate([{ rotate: '0deg' }, { rotate: '-8deg' }, { rotate: '7deg' }, { rotate: '0deg' }], { duration: 520 });
    await sleep(520);
    jar.querySelector('.lid').animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(50%, -280%) rotate(45deg)', opacity: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' });
    const r = s.rel(jar); s.fx.sparks(r.x, r.t, 24);
    await sleep(380);
    jar.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, fill: 'forwards' }).finished.then(() => jar.remove(), () => jar.remove());
    if (isIn) this.markRead(m);
    await s.playJar(m.recipe);
    if (isIn && s.ksNear() && !s.walking) { s.play('wave', 2200); s.say(`${m.nick || Sync.partnerName()} 寄来的星光真好看`, 2600); }
  },

  /* ---------- 写信 ---------- */
  needBind(s) {
    const line = '先关上门，在门牌上挂上你们的暗号，才能寄给 TA 哦';
    if (s.ksNear() && !s.walking) { s.play('wave', 3000); s.say(line, 3400); }
    else { s.status('🚪', '还没挂上暗号', '关上门，点门牌，挂上你们的暗号'); s.flash(4000); }
  },
  openWrite(s) {
    if (!Sync.bind) return this.needBind(s);
    const pn = Sync.partnerName(), online = Sync.online(); let seal = CONFIG.seals[0];
    s.openCard({
      from: s.spots.letters, cls: 'kc-writecard', html: `
      <h2>写给 ${esc(pn)}</h2>
      <div class="kc-write"><div class="paper"><textarea maxlength="${CONFIG.letterMax}" placeholder="想说的话，慢慢写…"></textarea></div></div>
      <div class="kc-row kc-wrow"><div class="kc-seals"><span>火漆</span>${CONFIG.seals.map((c, i) => `<button data-c="${c}" style="background:${c}" class="${i ? '' : 'on'}" title="火漆的颜色"></button>`).join('')}</div><div class="kc-count"></div></div>
      <p class="kc-note">${online ? `${esc(pn)}在线，寄出后马上就能收到。` : `${esc(pn)}现在不在线。信会先放在你这边，等你们都开着窗时送过去。`}${Care.view().reason === 'ta-sleep' ? `${esc(NAME())}会守在 TA 那边，等 TA 醒来交给 TA。` : ''}</p>
      <button class="kc-big" data-a="send">寄 出</button>`,
      onMount: inner => {
        const ta = inner.querySelector('textarea'), cnt = inner.querySelector('.kc-count');
        ta.value = Store.get('draft', '');
        const upd = () => { cnt.textContent = `${[...ta.value].length} / ${CONFIG.letterMax}`; Store.set('draft', ta.value); };
        ta.addEventListener('input', upd); upd(); setTimeout(() => ta.focus(), 140);
        inner.querySelectorAll('.kc-seals button').forEach(b => b.addEventListener('click', () => { seal = b.dataset.c; inner.querySelectorAll('.kc-seals button').forEach(x => x.classList.toggle('on', x === b)); }));
        inner.querySelector('[data-a="send"]').addEventListener('click', () => {
          const t = ta.value.trim();
          if (!t) { inner.querySelector('.paper').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 }); ta.focus(); return; }
          this.post(s, t, seal);
        });
      }
    });
  },
  async post(s, text, seal) {
    const card = s.cardState && s.cardState.card, from = card ? s.rel(card) : { x: s.root.clientWidth / 2, y: s.root.clientHeight / 2 }, pn = Sync.partnerName();
    Store.del('draft');
    await s.closeCard(true);
    await s.flyTo('letter', from, s.isOpen && s.dest === 'room' ? s.taPoint() : s.spotPoint('letters'), this.seal(seal));
    this.sendLetter(text, seal);
    const asleep = Care.view().reason === 'ta-sleep';
    if (s.ksVisible() && !s.walking) { s.play('wave', 2400); s.say(asleep ? '我替 TA 收着，TA 醒来就给 TA' : Sync.online() ? '寄出去啦' : `等 ${pn} 上线就送到`, 2600); }
    else { s.status('💌', '信寄出去了', Sync.online() ? '马上就到' : `等 ${pn} 上线就送到`); s.flash(4500); }
  },

  /* ---------- 星光瓶 ---------- */
  openJar(s) {
    const pn = Sync.bind ? Sync.partnerName() : 'TA';
    s.openCard({
      from: s.spots.jar, cls: 'kc-jarcard', html: `
      <h2>装一瓶星光</h2>
      <p class="lead">写一个画面，或者一句心情。${esc(NAME())}会把它调成一瓶星光${Sync.bind ? `寄给 ${esc(pn)}，TA 打开时，星光会在 TA 的窗里慢慢飘出来` : '，先在你的窗里飘给你看。挂上暗号之后，就能寄给 TA 了'}。</p>
      <div class="kc-field"><input class="kc-in" maxlength="40" placeholder="比如：你那边下雪了吗"><button class="kc-btn pri" data-a="make" style="flex:none">调一瓶</button></div>
      <div class="kc-chips">${Object.keys(FX_PRESETS).map(k => `<button data-p="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <p class="kc-note">${AI.ready() ? `${esc(NAME())}会用 AI 帮你调，每一瓶都不一样。星光只在窗里飘，不会盖住你的桌面。` : `在门牌里填上「看山的智慧」，${esc(NAME())}就能调出独一无二的星光；现在会从上面这些配方里挑最像的一瓶。`}</p>`,
      onMount: inner => {
        const inp = inner.querySelector('input'); setTimeout(() => inp.focus(), 140);
        const make = () => { const t = inp.value.trim(); if (!t) { inp.focus(); return; } this.brew(s, t); };
        inner.querySelector('[data-a="make"]').addEventListener('click', make);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) make(); });
        inner.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => this.brew(s, '', b.dataset.p)));
      }
    });
  },
  async brew(s, text, preset) {
    await s.closeCard(); s.closeBar();
    let recipe;
    if (preset) recipe = sanitizeRecipe(FX_PRESETS[preset]);
    else {
      const jr = s.spotPoint('jar'), spin = setInterval(() => s.alive && s.fx.sparks(jr.x, jr.t, 3, '#E6D6FF'), 260);
      const withKs = s.ksNear() && !s.walking;
      if (withKs) { s.busyUntil = Date.now() + 40000; s.setAnim('laptop'); s.say('我调调看…', 40000); }
      else { s.status('✨', '正在调一瓶星光…', '稍等一下'); s.flash(40000); }
      const r = await AI.recipe(text); clearInterval(spin);
      if (withKs) { s.hush(); s.busyUntil = 0; } else s.flash(0);
      recipe = r.recipe;
      if (r.error) toast('AI 这次没调出来，先用现成的配方（' + r.error + '）', 4200, s.doc);
    }
    this.previewJar(s, recipe, text);
  },
  previewJar(s, recipe, text) {
    s.bar([
      Sync.bind ? { label: `寄给 ${Sync.partnerName()}`, cls: 'pri', fn: () => this.postJar(s, recipe) }
        : { label: '挂上暗号后才能寄', cls: 'pri', fn: () => { s.closeBar(); this.needBind(s); } },
      { label: '再调一瓶', fn: () => { s.closeBar(); if (text) this.brew(s, text); else this.openJar(s); } },
      { label: '算了', fn: () => s.closeBar() }
    ]);
    s.playJar(recipe);
  },
  async postJar(s, recipe) {
    s.closeBar(); const pn = Sync.partnerName();
    await s.flyTo('jar', { x: s.root.clientWidth / 2, y: s.root.clientHeight / 2 }, s.isOpen && s.dest === 'room' ? s.taPoint() : s.spotPoint('jar'));
    this.sendJar(recipe);
    if (s.ksVisible() && !s.walking) { s.play('wave', 2400); s.say(`${pn} 打开就能看到`, 2600); }
    else { s.status('✨', '星光寄出去了', Sync.online() ? '马上就到' : `等 ${pn} 上线就送到`); s.flash(4500); }
  }
};

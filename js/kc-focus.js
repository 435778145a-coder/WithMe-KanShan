'use strict';
/* =====================================================================
   开窗 · 专注时钟（小书房的书桌上）
   定一段专注的时间（25 / 30 / 45 / 60 分钟），看山抱着小电脑陪你一起学。
   TA 那边窗户下沿会看到"你在专注、还剩多久"，你也看得到 TA 的。专注完会记进日记本。
   时间用"还剩多少毫秒"同步，就算两台电脑的钟不一样，看到的也一样。
   ===================================================================== */
const Focus = {
  mine: null, theirs: null, wasTheirs: false,

  init() {
    this.mine = Store.get('focus', null);
    if (this.mine && Date.now() >= this.mine.end) this.finish(true);   // 关着窗时已经到点了：照样记下来
  },
  active() { return !!(this.mine && Date.now() < this.mine.end); },
  theirsActive() { return !!(this.theirs && Date.now() < this.theirs.end && Sync.online()); },
  left(f) { return f ? Math.max(0, f.end - Date.now()) : 0; },
  clock(ms) { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; },
  progress(f) { return f ? clamp(1 - this.left(f) / f.total, 0, 1) : 0; },
  info() { return this.active() ? { remain: this.left(this.mine), total: this.mine.total, topic: this.mine.topic || '' } : null; },

  start(min, topic) {
    const total = clamp(+min || 25, 1, 180) * 60000, now = Date.now();
    if (Care.near && Care.near.role === Care.myRole()) { Care.near = null; Store.del('near'); if (Sync.bind) Sync.send({ k: 'near', remain: 0 }); }   // 开始专注就不算"叫过来"了
    this.mine = { start: now, end: now + total, total, topic: String(topic || '').trim().slice(0, 20) };
    Store.set('focus', this.mine);
    Diary.log('focus', `开始专注 ${Math.round(total / 60000)} 分钟${this.mine.topic ? '：' + this.mine.topic : ''}`);
    Sync.presence(); App.onFocusChange(true);
  },
  stop() { if (this.mine) this.finish(false, true); },
  finish(silent, early) {
    const f = this.mine; if (!f) return; this.mine = null; Store.del('focus');
    const min = Math.max(1, Math.round((Math.min(Date.now(), f.end) - f.start) / 60000));
    Diary.log('focus', early ? `专注了 ${min} 分钟，提前休息` : `专注完成 ${min} 分钟${f.topic ? '：' + f.topic : ''}`);
    if (Sync.bind && Sync.online()) Sync.send({ k: 'focus-done', min, topic: f.topic || '', early: !!early });
    Sync.presence();
    if (!silent) App.onFocusChange(false, { min, early });
  },
  // TA 的专注状态（跟着心跳一起来）
  adopt(p) {
    if (p && isFinite(+p.remain) && +p.remain > 0) this.theirs = { end: Date.now() + clamp(+p.remain, 0, 3 * 3600000), total: clamp(+p.total || 0, 60000, 3 * 3600000), topic: String(p.topic || '').slice(0, 20) };
    else this.theirs = null;
    const now = this.theirsActive(); if (now && !this.wasTheirs) App.onTheirFocus(true); this.wasTheirs = now;
  },
  tick() {
    if (this.mine && Date.now() >= this.mine.end) this.finish(false);
    if (this.wasTheirs && !this.theirsActive()) this.wasTheirs = false;
  },

  /* ---------- 卡片 ---------- */
  open(s) {
    if (!s) return;
    s.openCard({ from: s.spots.clock && s.dest === 'study' ? s.spots.clock : s.focusEls.me, cls: 'kc-focus-card', html: '<div data-f></div>', onMount: inner => this.render(s, inner) });
  },
  render(s, inner) {
    inner = inner || (s && s.cardInner()); const box = inner && inner.querySelector('[data-f]'); if (!box) return;
    const pn = Sync.partnerName(), t = this.theirsActive() ? this.theirs : null;
    const taLine = t ? `<p class="kc-note">${esc(pn)} 正在专注${t.topic ? `「${esc(t.topic)}」` : ''}，还剩 ${this.clock(this.left(t))}。</p>` : '';
    if (this.active()) {
      const f = this.mine;
      box.innerHTML = `<h2>专注中</h2><div class="big" data-left>${this.clock(this.left(f))}</div>
        <div class="topic">${f.topic ? esc(f.topic) : `${esc(NAME())}在旁边陪你`}</div>${taLine}
        <div class="kc-row"><button class="kc-btn" data-stop>提前结束</button><button class="kc-btn pri" data-hide>继续专注</button></div>`;
      box.querySelector('[data-hide]').addEventListener('click', () => s.closeCard());
      box.querySelector('[data-stop]').addEventListener('click', e => App.confirmBtn(e.currentTarget, '再点一次，确定结束', () => { this.stop(); s.closeCard(); }));
      clearInterval(this.cardT);
      this.cardT = setInterval(() => { const el = box.isConnected && box.querySelector('[data-left]'); if (!el) { clearInterval(this.cardT); return; } el.textContent = this.clock(this.left(this.mine)); }, 500);
      return;
    }
    let min = Store.get('focusMin', 30); if (!CONFIG.focusMinutes.includes(min)) min = 30;
    box.innerHTML = `<h2>专注时钟</h2>
      <p class="lead">定一段专注的时间，${esc(NAME())}陪你一起。${Sync.bind ? `${esc(pn)} 会在窗户下沿看到你在专注。` : ''}</p>
      ${taLine}
      <div class="kc-sec"><div class="kc-field"><label>多久</label><div class="kc-seg">${CONFIG.focusMinutes.map(m => `<button data-m="${m}" class="${m === min ? 'on' : ''}">${m} 分钟</button>`).join('')}</div></div>
        <div class="kc-field"><label>在做什么</label><input class="kc-in" data-topic maxlength="20" placeholder="可以不填，比如：读论文" value="${esc(Store.get('focusTopic', ''))}"></div></div>
      <button class="kc-big" data-go>开始专注</button>`;
    box.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => { min = +b.dataset.m; Store.set('focusMin', min); box.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); }));
    box.querySelector('[data-go]').addEventListener('click', () => {
      const topic = box.querySelector('[data-topic]').value.trim(); Store.set('focusTopic', topic);
      s.closeCard().then(() => this.start(min, topic));
    });
  }
};

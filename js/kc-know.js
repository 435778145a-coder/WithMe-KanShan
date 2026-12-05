'use strict';
/* =====================================================================
   开窗 · 小灯泡 & 日记本
   小灯泡：看山会根据你填的"我的收藏"，时不时想到一个小知识。你可以收进书架，也可以分享给 TA，
           TA 可以点 ❤️ 回应。这些都会记进日记本
   日记本（屋顶天台的桌上）：我们之间的点点滴滴 —— 摸头、敲一敲、信、星光瓶、小知识，
           还有你问看山的问题（这些只记在你这边）。可以导出成一份 Markdown 文档
   ===================================================================== */
const Know = {
  items: [],

  init() { this.items = Store.get('know', []); },
  save() { this.items = this.items.slice(-200); Store.set('know', this.items); App.onKnowChange(); },
  get(id) { return this.items.find(k => k.id === id); },
  unseen() { return this.items.filter(k => k.from === 'ta' && !k.seen).length; },
  link(k) { return k && k.zhihu ? AI.zhihuUrl(k.zhihu) : ''; },

  /* ---------- 看山头上的小灯泡 ---------- */
  async openBulb(s) {
    if (!s) return;
    s.showBulb(false);
    const st = App.settings || {};
    s.openCard({
      from: s.bulbEl || s.actor, cls: 'kc-know-card', html: `
      <h2>看山想到一件事</h2>
      <div data-body><p class="big">嗯…让我想想<span class="kc-wait"><i></i><i></i><i></i></span></p></div>`,
      onMount: async inner => {
        const body = inner.querySelector('[data-body]');
        let k;
        try { k = await AI.tidbit(st.interests, this.items.map(x => x.title)); }
        catch (e) { if (inner.isConnected) body.innerHTML = `<p class="big">这次没想出来（${esc(e.message || e)}）。过一会儿再试试吧。</p>`; return; }
        if (!inner.isConnected) return;
        const item = { id: uid(), from: 'me', title: k.title, text: k.text, zhihu: k.zhihu, topic: k.topic, ts: Date.now(), shared: false, love: { me: false, ta: false }, seen: true };
        this.items.push(item); this.save();
        Diary.log('know', `看山想到：${item.title}`, item.text);
        this.renderOne(s, body, item);
      }
    });
  },
  renderOne(s, body, item) {
    if (!item.zhihu && typeof AI !== 'undefined' && AI.cleanKey) {
      item.zhihu = AI.cleanKey(item.topic || item.title);
      this.save();
    }
    const link = this.link(item);
    body.innerHTML = `<h3 class="t">${esc(item.title)}</h3><p class="big" style="white-space:pre-line">${esc(item.text)}</p>
      ${link ? `<p class="kc-note"><a class="kc-link" data-link>在知乎看看「${esc(item.zhihu)}」→</a></p>` : ''}
      <div class="kc-row" style="margin-top:.7em">
        ${Sync.bind ? `<button class="kc-btn pri" data-share ${item.shared ? 'disabled' : ''}>${item.shared ? '已分享给 TA' : `分享给 ${esc(Sync.partnerName())}`}</button>` : ''}
        <button class="kc-btn" data-keep ${item.kept ? 'disabled' : ''}>${item.kept ? '已收进书架' : '收进书架'}</button>
      </div>
      <div class="kc-row" style="margin-top:.6em;gap:.4em">
        <input type="text" data-followup placeholder="接着刚才的话题继续追问…" style="flex:1;min-width:0;padding:.45em .7em;border-radius:10px;border:1px solid rgba(120,95,75,.25);background:rgba(255,255,255,.75);font:inherit">
        <button class="kc-btn" data-ask-more>追问</button>
      </div>
      <p class="kc-note">点「收进书架」后仍可直接分享；右上角 ✕ 可收起卡片。</p>`;
    const L = body.querySelector('[data-link]'); if (L) L.addEventListener('click', () => App.openLink(link));
    const sh = body.querySelector('[data-share]');
    if (sh) sh.addEventListener('click', () => { this.share(item); sh.disabled = true; sh.textContent = '已分享给 TA'; if (s.ksVisible()) setTimeout(() => s.say('TA 会在书架上看到', 2400), 400); });
    const kp = body.querySelector('[data-keep]');
    if (kp) kp.addEventListener('click', () => {
      item.kept = true;
      this.save();
      kp.disabled = true;
      kp.textContent = '已收进书架';
      toast('已收进书架，仍可直接分享给 TA', 2200, s.doc);
    });
    const inp = body.querySelector('[data-followup]');
    const askBtn = body.querySelector('[data-ask-more]');
    const doFollowup = async () => {
      const fq = (inp && inp.value || '').trim();
      if (!fq || askBtn.disabled) return;
      askBtn.disabled = true;
      askBtn.textContent = '思考中…';
      inp.disabled = true;
      try {
        const prompt = `上一轮问题：${item.topic || item.title}\n上一轮回答：${item.text}\n用户追问：${fq}`;
        const r = await AI.ask(prompt);
        if (!body.isConnected) return;
        const reply = (r && r.reply) ? String(r.reply).trim() : '嗯…这个我再想想';
        item.topic = fq;
        item.text = `${item.text}\n\n追问「${fq}」：\n${reply}`.slice(0, 600);
        item.zhihu = AI.cleanKey((r && r.zhihu) || fq);
        item.shared = false;
        this.save();
        Diary.log('ask', `追问${NAME()}：${fq}`, reply);
        this.renderOne(s, body, item);
      } catch (e) {
        if (!body.isConnected) return;
        askBtn.disabled = false;
        askBtn.textContent = '追问';
        inp.disabled = false;
        toast('追问没成功：' + (e.message || e), 2600, s.doc);
      }
    };
    if (askBtn) askBtn.addEventListener('click', doFollowup);
    if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) doFollowup(); });
  },
  share(item) {
    if (!item || item.shared || !Sync.bind) return;
    item.shared = true; this.save();
    Sync.post('know', { id: item.id, title: item.title, text: item.text, zhihu: item.zhihu, nick: App.nick() });
    Diary.log('know', `把「${item.title}」分享给 ${Sync.partnerName()}`);
  },
  love(item) {
    if (!item || item.love.me) return;
    item.love.me = true; this.save();
    if (Sync.bind) Sync.post('react', { id: item.id, nick: App.nick() });
    Diary.log('react', `给 ${item.from === 'ta' ? Sync.partnerName() + ' 分享的' : ''}「${item.title}」点了 ❤️`);
  },

  /* ---------- 收到 TA 的 ---------- */
  receive(env) {
    const p = env.payload || {}, nick = String(p.nick || Sync.partnerName()).slice(0, 10), ts = +env.ts || Date.now();
    if (env.type === 'know') {
      const id = String(p.id || env.id).slice(0, 40); if (this.get(id)) return null;
      const item = { id, from: 'ta', nick, title: String(p.title || '').slice(0, 20), text: String(p.text || '').slice(0, 140), zhihu: AI.cleanKey(p.zhihu), ts, shared: true, love: { me: false, ta: false }, seen: false };
      if (!item.title) return null;
      this.items.push(item); this.save();
      Diary.log('know', `${nick} 分享了「${item.title}」`, item.text, ts, 'ta');
      return 'know';
    }
    if (env.type === 'react') {
      const item = this.get(String(p.id || '')); if (!item) return null;
      item.love.ta = true; this.save();
      Diary.log('react', `${nick} 给「${item.title}」点了 ❤️`, '', ts, 'ta');
      return 'react';
    }
    return null;
  },

  /* ---------- 小书房的书架 ---------- */
  openShelf(s) {
    if (!s) return;
    s.openCard({
      from: s.spots.books, cls: 'kc-shelfcard', html: `
      <h2>书架</h2>
      <p class="lead">${esc(NAME())}想到的小知识，和你们互相分享的，都放在这里。</p>
      <div class="kc-know"></div>
      <p class="kc-note" data-note></p>`,
      onMount: inner => { this.renderShelf(s, inner); }
    });
    let ch = false; this.items.forEach(k => { if (k.from === 'ta' && !k.seen) { k.seen = true; ch = true; } }); if (ch) this.save();
  },
  renderShelf(s, inner) {
    inner = inner || (s && s.cardInner()); if (!inner) return; const box = inner.querySelector('.kc-know'); if (!box) return;
    const pn = Sync.partnerName(), list = this.items.slice().reverse();
    box.innerHTML = list.length ? list.map(k => `<div class="kc-kitem" data-id="${esc(k.id)}"><b>${esc(k.title)}</b>${esc(k.text)}
      <div class="meta"><span>${k.from === 'ta' ? `${esc(k.nick || pn)} 分享的` : k.shared ? '你分享给 TA 的' : '只在你这儿'} · ${fmtTime(k.ts)}</span>
      ${k.zhihu ? `<a data-link>知乎「${esc(k.zhihu)}」</a>` : ''}
      ${k.from === 'me' && !k.shared && Sync.bind ? '<button data-share>分享给 TA</button>' : ''}
      ${k.from === 'ta' ? `<button data-love class="${k.love.me ? 'on' : ''}">${k.love.me ? '❤️ 已回应' : '🤍 回应一下'}</button>` : ''}
      ${k.from === 'me' && k.love.ta ? `<span>❤️ ${esc(pn)} 很喜欢</span>` : ''}</div></div>`).join('')
      : `<div class="kc-mempty">${AI.ready() && (App.settings || {}).interests ? `书架还空着。${esc(NAME())}头上冒出小灯泡时，点一下它。` : `在门牌里填上「看山的智慧」和「我的收藏」，${esc(NAME())}就会时不时想到小知识。`}</div>`;
    box.querySelectorAll('.kc-kitem').forEach(el => {
      const k = this.get(el.dataset.id); if (!k) return;
      const L = el.querySelector('[data-link]'); if (L) L.addEventListener('click', () => App.openLink(this.link(k)));
      const sh = el.querySelector('[data-share]'); if (sh) sh.addEventListener('click', () => { this.share(k); this.renderShelf(s); });
      const lv = el.querySelector('[data-love]'); if (lv) lv.addEventListener('click', () => { this.love(k); this.renderShelf(s); const r = s.rel(lv); s.fx.hearts(r.x, r.y, 3); });
    });
    const note = inner.querySelector('[data-note]'); if (note) note.textContent = Sync.bind ? '分享给 TA 的小知识，TA 可以点 ❤️ 回应你。' : '';
  }
};

/* ---------- 日记本 ---------- */
const Diary = {
  items: [],
  KINDS: { pat: '🤍', knock: '✊', letter: '💌', jar: '✨', know: '💡', react: '❤️', ask: '💭', enter: '🪟', bind: '🚪', focus: '⏳' },

  init() { this.items = Store.get('diary', []); },
  log(kind, text, detail = '', ts = Date.now(), who = 'me') {
    this.items.push({ kind, text: String(text).slice(0, 120), detail: String(detail || '').slice(0, 400), ts, who });
    this.items = this.items.slice(-1500); Store.set('diary', this.items);
  },
  sinceExport() { const t = Store.get('exportAt', 0); return this.items.filter(e => e.ts > t).length; },
  dayKey(ts) { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
  clock(ts) { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; },

  open(s) {
    if (!s) return;
    const n = this.sinceExport(), last = Store.get('exportAt', 0);
    s.openCard({
      from: s.spots.diary, cls: 'kc-diarycard', html: `
      <h2>日记本</h2>
      <p class="lead">我们之间的点点滴滴。你问${esc(NAME())}的问题只记在你这边，TA 看不到。</p>
      <div class="kc-diary"></div>
      <div class="kc-row" style="margin-top:.7em"><button class="kc-btn pri" data-export>导出成文档</button></div>
      <p class="kc-note">${last ? `上次导出是 ${fmtTime(last)}，之后新记了 ${n} 条。` : '导出的是一份 Markdown 文档，可以放进你的笔记软件，和你的收藏放在一起。'}</p>`,
      onMount: inner => {
        const box = inner.querySelector('.kc-diary'), list = this.items.slice(-200).reverse();
        let day = '', html = '';
        for (const e of list) {
          const k = this.dayKey(e.ts); if (k !== day) { day = k; html += `<div class="day">${k}</div>`; }
          html += `<div class="row"><i>${this.clock(e.ts)}</i>${this.KINDS[e.kind] || '·'} ${esc(e.text)}</div>`;
        }
        box.innerHTML = html || '<div class="kc-mempty">还没有记下什么。摸摸看山的头，写一封信，这里就会慢慢满起来。</div>';
        inner.querySelector('[data-export]').addEventListener('click', e => this.export(s, e.currentTarget));
      }
    });
  },
  markdown() {
    const me = App.nick() || '我', pn = Sync.partnerName();
    let md = `# 开窗日记 · ${me} & ${pn}\n\n导出于 ${fmtTime(Date.now())}\n`, day = '';
    for (const e of this.items) {
      const k = this.dayKey(e.ts); if (k !== day) { day = k; md += `\n## ${k}\n\n`; }
      md += `- ${this.clock(e.ts)} ${this.KINDS[e.kind] || ''} ${e.text}\n`;
      if (e.detail) md += String(e.detail).split('\n').map(l => `  > ${l}`).join('\n') + '\n';
      if (e.kind === 'know' && e.link) md += `  > ${e.link}\n`;
    }
    const kn = Know.items.filter(k => k.zhihu);
    if (kn.length) md += `\n## 书架上的小知识\n\n` + kn.map(k => `- **${k.title}**：${k.text} [知乎「${k.zhihu}」](${AI.zhihuUrl(k.zhihu)})`).join('\n') + '\n';
    return md;
  },
  async export(s, btn) {
    const name = `kaichuang-diary-${this.dayKey(Date.now())}.md`;
    if (btn) btn.disabled = true;
    try {
      const where = await App.saveFile(name, this.markdown());
      Store.set('exportAt', Date.now());
      toast(where ? `已保存到 ${where}` : '已下载', 3600, s.doc);
    } catch (e) { toast('没导出成功：' + (e.message || e), 3600, s.doc); }
    finally { if (btn) btn.disabled = false; }
  }
};

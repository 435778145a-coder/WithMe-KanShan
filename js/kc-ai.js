'use strict';
/* =====================================================================
   开窗 · 看山的智慧（可选）
   填上 AI 的密钥后：看山能回答问题（知识类的问题会附上知乎的搜索链接），能把一句话调成一瓶"星光"，
   还会根据你填的"我的收藏"，时不时冒出一个小灯泡，送你一个小知识
   问看山的话只在你这台电脑上，TA 看不到
   不填也能用：看山会用自己的小办法回答，星光瓶从现成的配方里挑
   密钥只存在这台电脑上，只发给你填的那个服务地址
   ===================================================================== */
const AI = {
  ACTIONS: ['none', 'corner', 'letter', 'jar', 'knock', 'mailbox', 'sky', 'study', 'roof', 'focus'],

  cfg() { const s = (App.settings && App.settings.ai) || {}; return { url: (s.url || CONFIG.ai.url).trim(), key: (s.key || '').trim(), model: (s.model || CONFIG.ai.model).trim() }; },
  ready() { return !!this.cfg().key; },

  async chat(messages, { json = false, maxTokens = 300, temperature = 0.9, timeout = 30000 } = {}) {
    const c = this.cfg();
    if (!c.key) throw new Error('还没有填密钥');
    const body = { model: c.model, messages, temperature, max_tokens: maxTokens, stream: false };
    if (json) body.response_format = { type: 'json_object' };
    if (/api\.deepseek\.com/i.test(c.url)) body.thinking = { type: 'disabled' };
    const doFetch = (IS_APP && TAURI.http && TAURI.http.fetch) ? TAURI.http.fetch : window.fetch.bind(window);
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await doFetch(c.url, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
        body: JSON.stringify(body)
      });
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        if (r.status === 401) throw new Error('密钥不对（401）');
        if (r.status === 402) throw new Error('账户余额不足（402）');
        if (r.status === 429) throw new Error('请求太频繁，等一会儿再试（429）');
        throw new Error(`服务返回 ${r.status} ${t.slice(0, 80)}`);
      }
      const d = await r.json();
      return String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('等太久了，网络可能不太好');
      throw e;
    } finally { clearTimeout(timer); }
  },
  parseJSON(text) {
    try { return JSON.parse(text); } catch (e) {}
    const m = String(text).match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
    return null;
  },

  context() {
    const me = App.nick() || '我', pn = Sync.partnerName(), v = Care.view(), p = Sync.partner || {};
    const myT = hhmm(localMinutes(App.tz())), theirT = p.tz ? hhmm(localMinutes(p.tz)) : '';
    const unread = Mail.unread(), last = Mail.lastLetter();
    const lines = [`你同时属于两个人：「${me}」（正在和你说话）和「${pn}」。`];
    if (!Sync.bind) lines.push(`${me}还没有和另一个人连上，现在只有你陪着${me}。`);
    else {
      lines.push(`${me}那边现在 ${myT}${theirT ? `，${pn}那边现在 ${theirT}` : ''}。`);
      lines.push(`${me}和${pn}共用一间房，左边一半是${me}的，右边一半是${pn}的，谁和你互动你就陪在谁身边。`);
      const why = { 'ta-sleep': `${pn}睡着了，你在${pn}那边守着，替${pn}收着信`, 'me-sleep': `${me}该睡觉了`, night: '两个人都睡了', me: `${pn}没在窗前，你在${me}身边`, ta: `${me}刚才不在窗前，你在${pn}身边`, both: '两个人都在窗前，谁和你互动你就陪在谁身边', idle: '两个人都醒着，但都没在窗前', called: `${me}刚把你叫到身边`, 'ta-called': `${pn}刚把你叫过去` }[v.reason];
      if (why) lines.push(`现在：${why}。`);
      if (!Sync.online()) lines.push(`${pn}现在不在线。`);
    }
    lines.push(unread ? `架子上有 ${unread} 封还没拆的信。` : '架子上没有没拆的信。');
    if (last) lines.push(`最近一封信是${last.dir === 'in' ? pn + '写给' + me : me + '写给' + pn}的（${fmtTime(last.ts)}）。`);
    return lines.join('\n');
  },

  async ask(question) {
    const q = String(question || '').trim().slice(0, 200);
    const local = this.localIntent(q);
    if (local && local.sure) return local;
    if (!this.ready()) return local || this.fallback(q);
    const sys = [
      `你是「${NAME()}」，一只住在两扇门之间的小北极狐，圆滚滚、慢吞吞、很温柔。`,
      this.context(),
      '说话规则：',
      '- 中文口语，像小动物说话。闲聊时一到两句，不超过 45 个字；可以偶尔用一个颜文字，不要用 emoji。',
      '- 如果是知识类、专业类的问题（怎么做、为什么、是什么），认真回答要点，不超过 90 个字；拿不准就说拿不准，不要编。并在 zhihu 字段给一个适合在知乎搜索的关键词（2-14 个字），让对方去知乎看更完整的讨论。闲聊、心情、和 TA 有关的话，zhihu 留空。',
      `- 你不是「${Sync.partnerName()}」，不要假装成 TA，不要替 TA 说话，不要编造 TA 的想法、行程或感受。`,
      '- 不知道的事就说不知道。不列清单，不说教。不要编造网址。',
      '- 当对方想念 TA、或有话想说时，可以轻轻提一下：写一封信、敲敲门、或者装一瓶星光送过去。但不要每次都提。',
      '- 如果对方说要专心工作、全屏、不想被打扰，就答应躲到屏幕角落。',
      '只输出一个 JSON：{"reply":"你要说的话","action":"none","zhihu":""}。action 只能是：none（默认）、corner（躲到屏幕角落）、letter（打开写信）、jar（打开星光瓶）、knock（替对方敲敲 TA 那边）、mailbox（打开收到的信）、sky（带对方看星空里的信）、study（去小书房）、roof（去屋顶天台）、focus（打开专注时钟，陪对方专注学习）。只有对方明确想做这件事时才填对应的 action。'
    ].join('\n');
    try {
      const text = await this.chat([{ role: 'system', content: sys }, { role: 'user', content: q }], { json: true, maxTokens: 320 });
      const o = this.parseJSON(text) || { reply: text };
      const reply = String(o.reply || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const action = this.ACTIONS.includes(o.action) ? o.action : 'none';
      const zhihu = this.cleanKey(o.zhihu);
      if (!reply) return local || this.fallback(q);
      return { reply, action, zhihu };
    } catch (e) {
      const r = local || this.fallback(q);
      return Object.assign({}, r, { error: e.message || String(e) });
    }
  },

  // 不用 AI 也能听懂的几句话
  localIntent(q) {
    const has = (...ws) => ws.some(w => q.includes(w)), pn = Sync.partnerName(), p = Sync.partner || {};
    if (has('专注', '专心', '番茄钟', '学习一会', '陪我学', '工作一会')) {
      const m = q.match(/(\d{1,3})\s*(分|min)/i), min = m ? clamp(+m[1], 5, 180) : 0;
      return { reply: min ? `好，我陪你专注 ${min} 分钟，加油` : '好呀，定个时间，我陪你', action: 'focus', min, sure: true };
    }
    if (has('全屏', '躲', '角落', '别打扰', '不要打扰', '先忙')) return { reply: '好，我先躲到角落里，有事敲敲我', action: 'corner', sure: true };
    if (has('星光', '特效', '瓶')) return { reply: '我们来调一瓶星光吧', action: 'jar', sure: true };
    if (has('写信', '写封信', '写一封')) return { reply: '好呀，信纸给你', action: 'letter', sure: true };
    if (has('敲门', '敲敲', '敲一下')) return { reply: Sync.bind ? `我替你敲敲${pn}那边` : '先挂上暗号，才能敲到 TA 那边哦', action: Sync.bind ? 'knock' : 'none', sure: true };
    if (has('星空', '星星')) return { reply: '我们去看看星空吧，每一封信都在那儿', action: 'sky', sure: true };
    if (has('书房')) return { reply: '走，去小书房', action: 'study', sure: true };
    if (has('天台', '屋顶')) return { reply: '去屋顶吹吹风吧', action: 'roof', sure: true };
    if (has('几点', '时间', '时差')) {
      if (!Sync.bind || !p.tz) return { reply: '我还不知道 TA 在哪儿呢…先挂上暗号吧', action: 'none', sure: true };
      const t = localMinutes(p.tz), sleeping = Care.inSleep(p.tz, p.sleep, p.wake);
      return { reply: `${pn}那边现在 ${hhmm(t)}${sleeping ? '，应该睡着了' : ''}`, action: 'none', sure: true };
    }
    if (has('信箱', '有信', '新信', '收到信')) { const n = Mail.unread(); return { reply: n ? `架子上有 ${n} 封新信哦` : '架子上空空的…要不要先写一封？', action: n ? 'mailbox' : 'none', sure: true }; }
    if (has('想你', '想TA', '想 TA', '想他', '想她', '好想')) return { reply: '那就写封信吧，我帮你送过去', action: 'letter', sure: false };
    if (has('晚安', '睡了', '去睡')) return { reply: '晚安，我会在你这边守着', action: 'none', sure: false };
    return null;
  },
  fallback(q) {
    const r = pick(['嗯嗯，我听着呢', '（歪了歪头）', '这个我不太懂…要不要写信问问 TA？', '我会一直在这里的']);
    const hint = !this.hinted && !this.ready(); this.hinted = true;
    return { reply: r, action: 'none', hint: hint ? '在门牌里填上「看山的智慧」，我就能多懂一点' : '' };
  },

  cleanKey(k) { return String(k || '').replace(/[\r\n"<>]/g, ' ').trim().slice(0, 20); },
  zhihuUrl(k) { return 'https://www.zhihu.com/search?type=content&q=' + encodeURIComponent(k); },

  // 小灯泡：根据"我的收藏"想一个小知识
  async tidbit(interests, avoid = []) {
    const topics = String(interests || '').split(/[\n,，、;；]+/).map(x => x.trim()).filter(Boolean).slice(0, 30);
    if (!topics.length) throw new Error('还没填"我的收藏"');
    const focus = pick(topics);
    const sys = [
      `你是「${NAME()}」，一只爱看书的小北极狐。下面是主人在知乎收藏过的话题或文章标题，代表他最近的兴趣。`,
      '请围绕其中一个话题，讲一个真实、准确、让人眼前一亮的小知识。拿不准的不要讲。',
      '只输出 JSON：{"title":"≤14 个字的标题","text":"≤90 个字的正文，口语、亲切","zhihu":"适合在知乎搜索延伸阅读的关键词，2-14 个字"}。',
      avoid.length ? '不要和这些重复：' + avoid.slice(-12).join('；') : ''
    ].join('\n');
    const out = await this.chat([{ role: 'system', content: sys }, { role: 'user', content: '我的收藏：\n' + topics.join('\n') + '\n这次多想想：' + focus }], { json: true, maxTokens: 360, temperature: 1 });
    const o = this.parseJSON(out) || {};
    const title = String(o.title || '').trim().slice(0, 20), text = String(o.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!title || !text) throw new Error('这次没想好');
    return { title, text, zhihu: this.cleanKey(o.zhihu) || focus.slice(0, 14), topic: focus };
  },

  // 把一句话调成一瓶星光
  async recipe(text) {
    const t = String(text || '').trim().slice(0, 60);
    const fromPreset = () => { const r = Object.assign({}, FX_PRESETS[presetFor(t)]); if (t) r.caption = t.slice(0, 40); return sanitizeRecipe(r); };
    if (!this.ready()) return { recipe: fromPreset(), via: 'preset' };
    const sys = [
      '你是一个粒子特效调配师。把用户的一句话变成一份让人心动的粒子特效配方，只输出 JSON。',
      '字段：name（≤8 个字的名字）、caption（≤24 个字，温柔的一句话，会显示给收到的人）、duration（3-15，秒）、tint（可选，#hex 底色，很淡地铺在画面上）、layers（1-3 层）。',
      '每层：shape（dot/star/spark/heart/petal/leaf/snow/bubble/drop/glyph）、glyph（shape=glyph 时 1-2 个字符）、colors（1-4 个 #hex）、count（1-160）、size（[最小,最大]，像素 1-40）、emit（top/bottom/left/right/center/everywhere）、motion（fall/rise/drift/swirl/burst/orbit/twinkle）、speed（[最小,最大] 0-300）、spin（-6~6）、wind（-1~1）、gravity（-1~1）、glow（0~1）、sway（0~1）。',
      '要好看、柔和、有画面感，颜色和谐；数量别太多。'
    ].join('\n');
    try {
      const out = await this.chat([{ role: 'system', content: sys }, { role: 'user', content: t || '想你' }], { json: true, maxTokens: 700, temperature: 1 });
      const o = this.parseJSON(out); if (!o || !Array.isArray(o.layers)) throw new Error('配方没看懂');
      return { recipe: sanitizeRecipe(o), via: 'ai' };
    } catch (e) { return { recipe: fromPreset(), via: 'preset', error: e.message || String(e) }; }
  },

  async test() {
    const t = await this.chat([{ role: 'user', content: '用不超过12个字，跟我打个招呼。' }], { maxTokens: 40 });
    return t.slice(0, 40);
  }
};

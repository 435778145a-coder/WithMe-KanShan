'use strict';
/* =====================================================================
   开窗 · 基础：配置、存储、小工具、窗口控制
   想改文案、时间、大小？改这里的 CONFIG。
   ===================================================================== */
const CONFIG = {
  name: '看山',
  // 房间风格：每人给自己那一半选一个。letters / jar 是画里信和星光瓶的位置（相对整张图的 x, y, 宽, 高），没画的就用代码摆一个
  styles: {
    // letters / jar：架子上的信和星光瓶（相对整张图的 x, y, 宽, 高）；art 表示图里本来就画了；plank 是代码画的小木架 [x, 架面 y, 宽]
    cozy:   { name: '温暖小屋', letters: [.085, .10, .075, .16], jar: [.24, .06, .065, .21], art: { letters: true, jar: true } },
    cream:  { name: '奶油白',   letters: [.04, .24, .07, .095], jar: [.11, .15, .065, .185], art: { jar: true } },
    forest: { name: '森林木屋', letters: [.178, .255, .06, .105], jar: [.246, .205, .045, .155], plank: [.17, .36, .13], wood: 'forest' },
    sea:    { name: '海边小屋', letters: [.112, .13, .058, .095], jar: [.17, .09, .042, .135], plank: [.105, .225, .115], wood: 'sea' },
    wa:     { name: '和风',     letters: [.056, .075, .058, .09], jar: [.126, .035, .042, .13], plank: [.047, .165, .133], wood: 'wa' }
  },
  study: { screen: [.465, .27, .135, .22], books: [.305, .39, .11, .17], clock: [.425, .53, .065, .125] },
  roof: { diary: [.478, .545, .045, .085] },
  kanshan: {
    idle: 'assets/kanshan/idle.gif', wave: 'assets/kanshan/wave.gif', sway: 'assets/kanshan/sway.gif',
    laptop: 'assets/kanshan/laptop-loop.gif', doze: 'assets/kanshan/doze.gif', ball: 'assets/kanshan/ball.gif'
  },
  // 抱电脑分三段：拿出电脑坐下（播一次）→ 打字（一直循环）→ 合上电脑站起来（播一次）
  // 平时偶尔拿出电脑看点东西：原本那段完整动画，播一次（6 秒）就收起来
  browse: { path: 'assets/kanshan/laptop-browse.gif', ms: 6000 },
  laptopClip: { in: 'assets/kanshan/laptop-in.gif', loop: 'assets/kanshan/laptop-loop.gif', out: 'assets/kanshan/laptop-out.gif', inMs: 2250, loopMs: 900, outMs: 2800 },
  // 看山在房间里的位置（左边是我，右边是 TA）
  spots: { me: 16, mid: 16, ta: 84, door: 36 },   // door：TA 的门关着时，看山守在门口

  // 三档大小：整个窗口的宽度（像素）
  sizes: [560, 720, 900],
  sceneRatio: 142 / 62,
  cornerSize: 150,

  idleMinutes: 15,          // 桌面版：多久没碰键盘鼠标，就算"不在窗前"
  webIdleMinutes: 60,       // 网页版看不到别的软件里的操作，放宽一些
  summonMinutes: 3,         // 叫看山过来之后，它陪你多久再回到原来的位置
  visitCloseSeconds: 180,   // 去书房 / 天台 / 星空，多久没动静就回到房间
  bulbMinutes: [25, 50],    // 看山头上冒小灯泡的间隔（填了 AI 和"我的收藏"才会冒）
  focusMinutes: [25, 30, 45, 60],
  seeDwellMs: 1500,          // 看穿窗户：鼠标停住多久开始变透明   // 小书房的专注时钟

  activities: { browse: 2, idle: 4, sway: 2, ball: 1 },
  lateNight: { doze: 4, browse: 1, idle: 1 },
  activitySeconds: [25, 60],
  nightHours: [18.5, 6.5],
  chatChance: { never: 0, rarely: 1 / 30, often: 1 / 8 },

  sync: {
    heartbeatSeconds: 12, onlineSeconds: 40,
    prefix: 'kaichuang-v4', peerScript: 'vendor/peerjs.min.js', salt: 'kaichuang|open-the-door|2'
  },
  letterMax: 200,

  ai: { url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-flash' },

  lines: {
    greet: ['你来啦', '我在呢', '今天也一起加油', '嘿，你好呀'],
    click: ['嘿嘿，好舒服', '我在呢', '要休息一下吗？', '再摸一下', '别太累啦'],
    lateClick: ['好困…但我陪着你', '还不睡呀', '再陪你一会儿'],
    chat: ['喝口水吧', '伸个懒腰', '我在这儿哦', '抬头看看远处吧'],
    bye: ['明天见', '我会在这里等你', '晚点见~'],
    come: ['我来啦', '叫我吗？', '来啦来啦'],
    patted: ['{p} 摸了摸我的头', '{p} 刚刚摸了摸我', '{p} 在想你哦']
  },
  seals: ['#D9534F', '#E89A4B', '#7FA7E0', '#9B7FD4'],
  timezones: [
    ['', '跟随这台电脑'], ['Asia/Hong_Kong', '香港'], ['Asia/Shanghai', '北京 / 上海'], ['Asia/Tokyo', '东京'],
    ['Asia/Singapore', '新加坡'], ['Australia/Sydney', '悉尼'], ['Europe/London', '伦敦'], ['Europe/Paris', '巴黎 / 柏林'],
    ['America/New_York', '纽约'], ['America/Chicago', '芝加哥'], ['America/Los_Angeles', '洛杉矶 / 旧金山'], ['Pacific/Auckland', '奥克兰']
  ]
};

/* ---------- 运行环境 ---------- */
const TAURI = window.__TAURI__ || null;     // 桌面版里才有
const IS_APP = !!TAURI;
const PROFILE = (new URLSearchParams(location.search).get('as') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8);

/* ---------- 存储（?as=A / ?as=B 是两套独立的数据，用来一个人测试两个人） ---------- */
const Store = {
  prefix: 'kc4_' + (PROFILE ? 'p' + PROFILE : 'main') + '_',
  get(k, d = null) { try { const v = localStorage.getItem(this.prefix + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(this.prefix + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(this.prefix + k); } catch (e) {} },
  clearAll() { try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(this.prefix)) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); } catch (e) {} }
};

/* ---------- 小工具 ---------- */
const abs = p => new URL(p, location.href).href;
const pick = a => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function deviceId() { const a = new Uint8Array(16); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAME = () => CONFIG.name;
function fill(t, vars) { return String(t).replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? vars[k] : ''); }
function weighted(obj) { const e = Object.entries(obj); let r = Math.random() * e.reduce((a, [, w]) => a + w, 0); for (const [k, w] of e) { if ((r -= w) <= 0) return k; } return e[0][0]; }
function toMin(t) { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function systemTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } }
function localMinutes(tz, at = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at));
    return +parts.find(p => p.type === 'hour').value * 60 + +parts.find(p => p.type === 'minute').value;
  } catch (e) { const d = new Date(at); return d.getHours() * 60 + d.getMinutes(); }
}
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const inRange = (m, s, e) => s <= e ? (m >= s && m < e) : (m >= s || m < e);
function isNightAt(tz) { const h = localMinutes(tz) / 60, [a, b] = CONFIG.nightHours; return h >= a || h < b; }
function fmtTime(ts) { const d = new Date(ts), p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; }
function fmtLeft(ms) {
  if (ms < 60000) return Math.max(1, Math.round(ms / 1000)) + ' 秒';
  const m = Math.ceil(ms / 60000); return m < 60 ? m + ' 分钟' : Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分钟' : '');
}
function toast(msg, ms = 2800, doc = document) {
  const t = doc.createElement('div'); t.className = 'kc-toast'; t.textContent = msg; doc.body.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 320); }, ms);
}
async function sha(text) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { // 极少数环境没有 subtle：退而求其次
    let h1 = 0x811c9dc5, h2 = 0x1234567; for (const ch of text) { const c = ch.codePointAt(0); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
    return ((h1 >>> 0).toString(16) + (h2 >>> 0).toString(16)).padStart(16, '0').repeat(4);
  }
}
const Preload = []; function preload() {
  const imgs = [...Object.values(CONFIG.kanshan), ...Object.keys(CONFIG.styles).flatMap(k => [roomImg(k, 'day'), roomImg(k, 'night')]),
    'assets/scenes/study-day.jpg', 'assets/scenes/study-night.jpg', 'assets/scenes/roof-day.jpg', 'assets/scenes/roof-dusk.jpg', 'assets/scenes/roof-night.jpg'];
  imgs.forEach(src => { const i = new Image(); i.src = abs(src); Preload.push(i); });
  // 抱电脑的三段先存在内存里：每次都能从第一帧开始播
  const C = CONFIG.laptopClip;
  [C.in, C.loop, C.out, CONFIG.browse.path].forEach(p => { try { fetch(abs(p)).then(r => r.ok ? r.blob() : null).then(b => { if (b) Clips[p] = b; }).catch(() => {}); } catch (e) {} });
}
const Clips = {};
function clipUrl(path) { const b = Clips[path]; return b ? URL.createObjectURL(b) : abs(path) + '?r=' + Date.now(); }
const roomImg = (style, t) => `assets/scenes/room-${CONFIG.styles[style] ? style : 'cozy'}-${t}.jpg`;
// 某个时区现在是白天、黄昏还是夜里
function dayPart(tz) { const h = localMinutes(tz) / 60; return (h >= 17 && h < 19) ? 'dusk' : isNightAt(tz) ? 'night' : 'day'; }
function sceneSize(i) { const w = CONFIG.sizes[i] == null ? CONFIG.sizes[1] : CONFIG.sizes[i]; return { w, h: Math.round(w / CONFIG.sceneRatio) }; }

/* ---------- 桌面版的窗口控制（网页版里这些都是空操作） ---------- */
const AppWin = {
  w() { try { return TAURI.window.getCurrentWindow(); } catch (e) { return null; } },
  async size(w, h) { try { await this.w().setSize(new TAURI.dpi.LogicalSize(Math.round(w), Math.round(h))); } catch (e) { console.warn(e); } },
  async pos(x, y) { try { await this.w().setPosition(new TAURI.dpi.PhysicalPosition(Math.round(x), Math.round(y))); } catch (e) { console.warn(e); } },
  async outerPos() { try { return await this.w().outerPosition(); } catch (e) { return null; } },
  async innerSize() { try { return await this.w().innerSize(); } catch (e) { return null; } },
  async scale() { try { return await this.w().scaleFactor(); } catch (e) { return 1; } },
  async monitor() { try { return await TAURI.window.currentMonitor(); } catch (e) { return null; } },
  async cursor() { return TAURI.window.cursorPosition(); },
  drag() { try { this.w().startDragging(); } catch (e) {} },
  top(on) { try { this.w().setAlwaysOnTop(!!on); } catch (e) {} },
  center() { try { this.w().center(); } catch (e) {} },
  hide() { try { return this.w().hide(); } catch (e) {} },
  show() { try { this.w().show(); this.w().setFocus(); } catch (e) {} },
  ignore(on) { try { return this.w().setIgnoreCursorEvents(!!on); } catch (e) {} },
  listen(name, fn) { try { return TAURI.event.listen(name, fn); } catch (e) {} },
  // 平滑地改变窗口大小（几帧里慢慢变过去）
  async animateSize(from, to, ms = 260) {
    const steps = Math.max(1, Math.round(ms / 30));
    for (let i = 1; i <= steps; i++) {
      const k = i / steps, e = 1 - Math.pow(1 - k, 3);
      await this.size(from.w + (to.w - from.w) * e, from.h + (to.h - from.h) * e);
      await sleep(16);
    }
  }
};

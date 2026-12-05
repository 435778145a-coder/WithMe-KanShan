'use strict';
/* =====================================================================
   开窗 · 联网
   1. 见面：两个人输入同一个暗号 → 在"门外"碰头，看到对方的名字
   2. 确认：两个人都点"是 TA" → 两台电脑互相记住对方（各有一串随机身份码）
   3. 绑定：之后只用两个身份码算出来的专属通道连接，跟暗号再无关系
      —— 别人就算用了同样的暗号，也进不了你们的门
   连接方式：两边都开着时直接连上（经过公共的牵线服务器握手，内容加密传输）
   本地测试（网址带 ?as=A / ?as=B）：同一个浏览器里的两个标签页互相连接
   ===================================================================== */
class LocalLink {
  constructor(sync, kind, room, role) { this.s = sync; this.kind = kind; this.room = room; this.role = role; this.up = false; }
  start() {
    if (this.kind === 'meet') {
      const key = 'kc4_local_meet_' + this.room, me = App.device(), now = Date.now();
      let m = {}; try { m = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) {}
      const free = r => !m[r] || m[r].dev === me || now - m[r].ts > 30000;
      this.role = (m.a && m.a.dev === me) ? 'a' : (m.b && m.b.dev === me) ? 'b' : free('a') ? 'a' : free('b') ? 'b' : null;
      if (!this.role) { this.s.onMeetFull(this); return; }
      const claim = () => { try { const cur = JSON.parse(localStorage.getItem(key) || '{}'); cur[this.role] = { dev: me, ts: Date.now() }; localStorage.setItem(key, JSON.stringify(cur)); } catch (e) {} };
      claim(); this.keep = setInterval(claim, 10000);
    }
    this.ch = new BroadcastChannel(`kc4-${this.kind}-${this.room}`);
    this.ch.onmessage = e => {
      const d = e.data; if (!d || d.from === this.role) return;
      if (!this.up) { this.up = true; this.s.onLinkUp(this); }
      if (d.k === 'hi') this.post({ k: 'hi-back' });
      this.s.onData(d, this);
    };
    this.s.onLinkReady(this);
    this.post({ k: 'hi' });
  }
  post(o) { try { this.ch && this.ch.postMessage(Object.assign({ from: this.role }, o)); } catch (e) {} }
  send(o) { this.post(o); }
  stop() { clearInterval(this.keep); try { this.ch && this.ch.close(); } catch (e) {}
    if (this.kind === 'meet' && this.role) { try { const key = 'kc4_local_meet_' + this.room; const cur = JSON.parse(localStorage.getItem(key) || '{}'); if (cur[this.role] && cur[this.role].dev === App.device()) { delete cur[this.role]; localStorage.setItem(key, JSON.stringify(cur)); } } catch (e) {} } }
}

class PeerLink {
  constructor(sync, kind, room, role) { this.s = sync; this.kind = kind; this.room = room; this.role = role; this.conn = null; this.tries = 0; this.up = false; this.waitFor = 0; this.nextTry = 0; }
  idFor(role) { return `${CONFIG.sync.prefix}-${this.kind === 'meet' ? 'm' : 'p'}-${this.room}-${role}`; }
  status(t) { if (this.s.link === this) this.s.setStatus(t); }
  start() {
    if (typeof Peer !== 'undefined') return this.begin();
    this.status('正在准备连接…');
    const sc = document.createElement('script'); sc.src = abs(CONFIG.sync.peerScript); sc.async = true;
    sc.onload = () => { if (!this.stopped) this.begin(); };
    sc.onerror = () => this.status('连接组件没加载上，请稍后重开');
    document.head.appendChild(sc);
  }
  begin() {
    this.open(this.kind === 'meet' ? 'a' : this.role);
    this.retry = setInterval(() => this.check(), 4000);
  }
  // 每 4 秒看一眼：掉线了就重连；连不上就慢慢放宽重试的间隔（最多 12 秒一次）
  check() {
    if (this.stopped || this.opening) return;
    if (!this.peer || this.peer.destroyed) { this.open(this.role); return; }
    if (this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) {} return; }
    if (this.conn && this.conn.open && this.kind === 'pair' && this.s.partnerSeen && Date.now() - this.s.partnerSeen > 60000) {
      try { this.conn.close(); } catch (e) {} this.conn = null; this.up = false;     // 线还连着但很久没消息：重新连一次
    }
    if ((!this.conn || !this.conn.open) && Date.now() >= this.nextTry) {
      this.connect(); this.waitFor = Math.min(12000, this.waitFor + 4000); this.nextTry = Date.now() + this.waitFor;
    }
  }
  open(role) {
    this.opening = true; this.role = role;
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    const peer = new Peer(this.idFor(role), { debug: 0 }); this.peer = peer;
    peer.on('open', () => { if (peer !== this.peer) return; this.opening = false; this.tries = 0; this.s.onLinkReady(this); this.connect(true); });
    peer.on('connection', c => { if (peer === this.peer) this.attach(c); });
    peer.on('disconnected', () => { if (peer !== this.peer || this.stopped || this.opening) return; this.status('网络断开了，正在重连…'); try { peer.reconnect(); } catch (e) {} });
    peer.on('error', err => {
      if (peer !== this.peer || this.stopped) return;
      const t = err && err.type;
      if (t === 'unavailable-id') {
        if (this.kind === 'meet') { if (role === 'a') setTimeout(() => !this.stopped && this.open('b'), 200); else { this.opening = false; this.s.onMeetFull(this); } return; }
        this.tries++; this.status(this.tries < 4 ? '正在重新连上这扇门…' : '这扇门好像在另一台电脑上开着');
        setTimeout(() => !this.stopped && this.open(role), 5000);
      } else if (t === 'peer-unavailable') { this.status(this.kind === 'meet' ? '在门外等 TA 输入同一个暗号…' : 'TA 现在没开着「开窗」，东西会先放在你这边'); }
      else if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') { this.opening = false; this.status('网络不太好，稍后自动重试'); }
      else { this.opening = false; this.status('连接出了点小问题，稍后自动重试'); }
    });
  }
  // 刚上线时两边都主动连一次；之后只由 b 负责重连。万一连出两条线，两边都留"b 发起的那条"
  connect(first) {
    if (!this.peer || this.opening || (this.conn && this.conn.open) || (this.role !== 'b' && !first)) return;
    try { const c = this.peer.connect(this.idFor(this.role === 'a' ? 'b' : 'a'), { reliable: true }); if (c) c.mine = true; this.attach(c); } catch (e) {}
  }
  preferred(c) { return (this.role === 'b') === !!c.mine; }
  attach(c) {
    if (!c) return;
    c.on('open', () => {
      if (this.stopped) { try { c.close(); } catch (e) {} return; }
      const old = this.conn;
      if (old && old !== c && old.open && this.preferred(old) && !this.preferred(c)) { try { c.close(); } catch (e) {} return; }
      this.conn = c; this.up = true; this.waitFor = 0; this.nextTry = 0;
      if (old && old !== c) { try { old.close(); } catch (e) {} }
      this.s.onLinkUp(this);
    });
    c.on('data', d => { if (d && typeof d === 'object') this.s.onData(d, this); });
    c.on('close', () => { if (this.conn === c) { this.conn = null; this.up = false; if (!this.stopped) this.s.onLinkDown(this); } });
    c.on('error', () => {});
  }
  send(o) { if (this.conn && this.conn.open) { try { this.conn.send(Object.assign({ from: this.role }, o)); return true; } catch (e) {} } return false; }
  stop() { this.stopped = true; clearInterval(this.retry); try { if (this.peer) this.peer.destroy(); } catch (e) {} }
}

const Sync = {
  bind: null, meet: null, link: null, status: '', partner: null, partnerSeen: 0, seen: null,
  meetPeer: null, meetMe: false, meetThem: false, meetFull: false,

  init() {
    this.bind = Store.get('bind', null); this.meet = Store.get('meet', null);
    this.partner = Store.get('partner', null); this.seen = new Set(Store.get('seen', []));
    this.start();
  },
  start() {
    this.stop(); this.meetPeer = null; this.meetMe = false; this.meetThem = false; this.meetFull = false; this.binding = false; clearTimeout(this.ackT);
    if (this.bind) { this.link = this.makeLink('pair', this.bind.room, this.bind.role); this.setStatus('正在连上 TA 的门…'); }
    else if (this.meet) { this.link = this.makeLink('meet', this.meet.room, null); this.setStatus('在门外等 TA 输入同一个暗号…'); }
    else { this.setStatus('还没有挂上门牌'); return; }
    try { this.link.start(); } catch (e) { this.setStatus('连接没启动成功：' + e.message); }
  },
  stop() { if (this.link) { try { this.link.stop(); } catch (e) {} } this.link = null; },
  makeLink(kind, room, role) { return PROFILE ? new LocalLink(this, kind, room, role) : new PeerLink(this, kind, room, role); },
  myRole() { return this.bind ? this.bind.role : null; },

  /* ---------- 见面 ---------- */
  async beginMeet(pw) {
    const norm = String(pw).trim().toLowerCase().replace(/\s+/g, '');
    const room = (await sha(CONFIG.sync.salt + '|meet|' + norm)).slice(0, 24);
    this.meet = { room, hint: [...pw.trim()][0] + '•••' }; Store.set('meet', this.meet);
    this.start(); App.onNetChange();
  },
  cancelMeet(msg, linger) {
    const link = this.link; this.link = null; this.meet = null; Store.del('meet'); this.meetPeer = null; this.meetMe = false; this.meetThem = false;
    if (link) setTimeout(() => { try { link.stop(); } catch (e) {} }, linger ? 600 : 0);   // 留一点时间把最后一句话送出去
    this.setStatus(msg || '还没有挂上门牌'); App.onNetChange();
  },
  confirmMeet(yes) {
    if (!this.meetPeer) return;
    if (!yes) { this.send({ k: 'reject' }); this.cancelMeet('已经离开门口。换一个只有你们知道的暗号吧', true); return; }
    this.meetMe = true; this.send({ k: 'confirm', device: App.device(), nick: App.nick() });
    // 我是后点的那个：等对方回一声"收到"再挂门牌（最多等 3 秒）
    if (this.meetThem) { clearTimeout(this.ackT); this.ackT = setTimeout(() => this.finishBind(), 3000); }
    App.onNetChange();
  },
  async finishBind() {
    if (this.binding || !this.meetPeer) return; this.binding = true; clearTimeout(this.ackT);
    const me = App.device(), them = this.meetPeer.device, devs = [me, them].sort();
    const room = (await sha(CONFIG.sync.salt + '|pair|' + devs.join('|'))).slice(0, 24);
    this.bind = { room, role: devs[0] === me ? 'a' : 'b', partnerDevice: them, partnerNick: this.meetPeer.nick || '', since: Date.now() };
    Store.set('bind', this.bind); Store.del('meet'); this.meet = null;
    this.partner = { nick: this.meetPeer.nick || '' }; Store.set('partner', this.partner);
    ['outbox', 'near'].forEach(k => Store.del(k));
    this.start(); App.onBound();
  },
  onMeetFull(link) { if (link && link !== this.link) return; this.meetFull = true; this.stop(); this.setStatus('这个暗号正被别人用着'); App.onNetChange(); },
  unbind(tell) {
    if (tell && this.link) this.link.send({ k: 'env', env: { id: uid(), type: 'unbind', payload: { nick: App.nick() }, from: this.myRole(), ts: Date.now() } });
    setTimeout(() => {
      this.stop(); this.bind = null; this.partner = null; this.partnerSeen = 0;
      ['bind', 'outbox', 'partner', 'near'].forEach(k => Store.del(k));
      this.setStatus('还没有挂上门牌'); App.onUnbound();
    }, tell ? 500 : 0);
  },

  /* ---------- 连接事件 ---------- */
  onLinkReady(link) { if (link !== this.link) return; if (link.kind === 'meet') this.setStatus('在门外等 TA 输入同一个暗号…'); else this.setStatus('已联网，正在找 TA 的门…'); },
  onLinkUp(link) {
    if (link !== this.link) return;
    if (link.kind === 'meet') { this.send({ k: 'hello', device: App.device(), nick: App.nick() }); this.setStatus('门外好像有人…'); }
    else { this.setStatus('和 TA 的门连上了'); this.presence(); this.flush(); }
  },
  onLinkDown(link) {
    if (link !== this.link) return;
    if (link.kind === 'meet') {
      if (this.binding) return;
      if (this.meetMe && this.meetThem) { this.finishBind(); return; }   // 两边都点过"是 TA"了，门牌照挂
      this.meetPeer = null; this.meetMe = false; this.meetThem = false; clearTimeout(this.ackT);
      this.setStatus('对方离开了门口，继续等 TA…'); App.onNetChange(); return;
    }
    this.setStatus('TA 暂时离开了'); App.onPartnerPresence();
  },
  onData(d, link) {
    if (link !== this.link) return;
    switch (d.k) {
      case 'hello': if (link.kind === 'meet') { this.meetPeer = { device: String(d.device || ''), nick: String(d.nick || '').slice(0, 10) }; this.send({ k: 'hello-ack', device: App.device(), nick: App.nick() }); App.onMeetFound(this.meetPeer); } break;
      case 'hello-ack': if (link.kind === 'meet' && !this.meetPeer) { this.meetPeer = { device: String(d.device || ''), nick: String(d.nick || '').slice(0, 10) }; App.onMeetFound(this.meetPeer); } break;
      case 'confirm':
        if (link.kind !== 'meet') break;
        this.meetThem = true;
        if (this.meetMe) { this.send({ k: 'confirm-ok' }); setTimeout(() => this.finishBind(), 1200); }   // 我先点的：回一声"收到"，稍等再挂门牌
        else App.onNetChange();
        break;
      case 'confirm-ok': if (link.kind === 'meet' && this.meetMe && this.meetThem) { clearTimeout(this.ackT); setTimeout(() => this.finishBind(), 300); } break;
      case 'reject': if (link.kind === 'meet') this.cancelMeet('对方说不是 TA。换一个只有你们知道的暗号吧'); break;
      case 'hi': if (link.kind === 'pair') { this.presence(); this.flush(); } break;
      case 'presence': if (link.kind === 'pair') this.onPresence(d.p || {}); break;
      case 'near': if (link.kind === 'pair' && Care.adoptNear(d.remain)) App.onNear(); break;
      case 'pat': if (link.kind === 'pair') App.onPat(); break;
      case 'enter': if (link.kind === 'pair') App.onEnter(); break;
      case 'focus-done': if (link.kind === 'pair') App.onTheirFocusDone(d); break;
      case 'env': if (link.kind === 'pair') this.receive(d.env); break;
      case 'ack': if (link.kind === 'pair') this.acked(d.id); break;
    }
  },
  send(o) { if (this.link) this.link.send(o); },

  /* ---------- 状态 ---------- */
  presence() { if (this.bind && this.link) this.send({ k: 'presence', p: App.presenceInfo() }); },
  onPresence(p) {
    const justOnline = !this.online();
    this.partnerSeen = Date.now();
    const style = CONFIG.styles[p.style] ? p.style : '';
    this.partner = { nick: String(p.nick || '').slice(0, 10), tz: p.tz || '', sleep: p.sleep || '23:30', wake: p.wake || '07:30', present: !!p.present, awake: !!p.awake, style };
    Store.set('partner', { nick: this.partner.nick, tz: this.partner.tz, sleep: this.partner.sleep, wake: this.partner.wake, style });
    if (this.partner.nick && this.bind && this.bind.partnerNick !== this.partner.nick) { this.bind.partnerNick = this.partner.nick; Store.set('bind', this.bind); }
    Focus.adopt(p.focus);
    App.onPartnerPresence(justOnline);
  },
  online() { return !!this.bind && Date.now() - this.partnerSeen < CONFIG.sync.onlineSeconds * 1000; },
  partnerName() { return (this.partner && this.partner.nick) || (this.bind && this.bind.partnerNick) || 'TA'; },
  setStatus(s) { this.status = s; App.onNetStatus(); },

  /* ---------- 要确保送到的东西（信、敲门、星光瓶、小知识、❤️） ---------- */
  outbox() { return Store.get('outbox', []); },
  post(type, payload, id) {
    if (!this.bind) return null;
    const env = { id: id || uid(), type, payload, from: this.bind.role, ts: Date.now() };
    const ob = this.outbox(); ob.push(env); Store.set('outbox', ob.slice(-100)); this.flush(); return env.id;
  },
  flush() { if (!this.bind || !this.link) return; this.outbox().forEach(env => this.send({ k: 'env', env })); },
  acked(id) { const ob = this.outbox(); if (!ob.some(e => e.id === id)) return; Store.set('outbox', ob.filter(e => e.id !== id)); App.onDelivered(id); },
  receive(env) {
    if (!env || !env.id || !this.bind || env.from === this.bind.role) return;
    this.send({ k: 'ack', id: env.id });
    if (this.seen.has(env.id)) return;
    this.seen.add(env.id); Store.set('seen', [...this.seen].slice(-400));
    App.onRemote(env);
  }
};

'use strict';
/* =====================================================================
   开窗 · 看山在房间里站在哪儿
   两个人共用一间房，看山就住在中间，不再轮流、不再倒计时：
   · 叫它（点自己那一半房间 / 问它问题）      → 它走过来陪你一会儿（像信鸽，需要时就来）
   · 有人在用专注时钟                          → 抱着小电脑陪那个人学（两个人都在专注就待在中间）
   · TA 睡着了                                → 它去 TA 那边守着打盹，信先替 TA 收着
   · 我睡着了                                  → 它在我这边守着
   · 两个人都睡了                              → 在中间打盹
   · 只有一个人在窗前                          → 走到那个人身边
   · 两个人都在 / 都不在                      → 待在中间
   两台电脑用同样的规则各自算，算出来是一样的；"叫它过来"会同步给对方
   ===================================================================== */
const Care = {
  cur: null, near: null,

  init() { this.near = Store.get('near', null); },
  reset() { this.cur = null; this.near = null; Store.del('near'); },

  inSleep(tz, sleep, wake, at) { return inRange(localMinutes(tz, at), toMin(sleep || '23:30'), toMin(wake || '07:30')); },
  me() {
    const s = App.settings || {}, present = App.isPresent();
    return { present, awake: present || !this.inSleep(App.tz(), s.sleep, s.wake) };
  },
  partner() {
    const p = Sync.partner;
    if (!Sync.bind || !p || !p.tz) return { known: false };
    const online = Sync.online(), present = online && !!p.present;
    return { known: true, online, present, awake: present || !this.inSleep(p.tz, p.sleep, p.wake) };
  },
  myRole() { return Sync.myRole() || 'a'; },
  theirRole() { return this.myRole() === 'a' ? 'b' : 'a'; },

  // 叫看山过来（who 是 a / b），过一会儿它会回到原来的位置
  summon(ms = CONFIG.summonMinutes * 60000) {
    this.near = { role: this.myRole(), until: Date.now() + ms }; Store.set('near', this.near);
    if (Sync.bind) Sync.send({ k: 'near', remain: ms });
  },
  adoptNear(remain) {
    const ms = clamp(+remain || 0, 0, 30 * 60000); if (!Sync.bind) return false;
    if (!ms) { if (this.near && this.near.role === this.theirRole()) { this.near = null; Store.del('near'); return true; } return false; }   // TA 那边不再叫它了
    this.near = { role: this.theirRole(), until: Date.now() + ms }; Store.set('near', this.near); return true;
  },
  nearActive() { return this.near && Date.now() < this.near.until ? this.near : null; },

  compute() {
    const me = this.me(), pa = this.partner(), n = this.nearActive();
    const mf = Focus.active(), tf = Focus.theirsActive();
    // 没连上对方，或对方没开着窗/不在线时，看山留在“我这边”
    if (!pa.known || !pa.online || !pa.present) {
      return { pos: 'me', doze: !me.awake && !mf, reason: mf ? 'focus' : 'solo' };
    }
    // 双方都开着时：谁互动/叫它，就走到谁那边
    if (n) return { pos: n.role === this.myRole() ? 'me' : 'ta', doze: false, reason: n.role === this.myRole() ? 'called' : 'ta-called' };
    // 专注时：谁在专注就陪谁（两边都在专注则留在我这边方便陪伴）
    if (mf && tf) return { pos: 'me', doze: false, reason: 'both-focus' };
    if (mf) return { pos: 'me', doze: false, reason: 'focus' };
    if (tf) return { pos: 'ta', doze: false, reason: 'ta-focus' };
    if (me.awake && !pa.awake) return { pos: 'ta', doze: true, reason: 'ta-sleep' };
    if (!me.awake && pa.awake) return { pos: 'me', doze: true, reason: 'me-sleep' };
    if (!me.awake && !pa.awake) return { pos: 'me', doze: true, reason: 'night' };
    if (me.present && !pa.present) return { pos: 'me', doze: false, reason: 'me' };
    if (!me.present && pa.present) return { pos: 'ta', doze: false, reason: 'ta' };
    // 两个人都在窗前且暂无新互动：保持当前所在侧（默认先在我这边）
    const keep = (this.cur && this.cur.pos === 'ta') ? 'ta' : 'me';
    return { pos: keep, doze: false, reason: me.present ? 'both' : 'idle' };
  },
  // 定时调用：返回 true 表示看山该挪地方了（或者该醒 / 该睡了）
  update() {
    const next = this.compute(), prev = this.cur; this.cur = next;
    return !prev || prev.pos !== next.pos || prev.doze !== next.doze || prev.reason !== next.reason;
  },
  view() { return this.cur || this.compute(); }
};

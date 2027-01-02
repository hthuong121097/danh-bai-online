// Máy chủ game bài online: sảnh, bàn, ví xu ảo, điểm danh, đồng hồ lượt.
// Chạy: npm install  rồi  npm start   (mặc định cổng 3000)
// Nên đặt biến môi trường SECRET (chuỗi ngẫu nhiên) để ví xu không bị làm giả.
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { GAMES } = require('./public/games.js');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.send('ok'));
const TTS = new Map();
app.get('/tts', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 180).trim();
  if (!q) return res.status(400).end();
  try {
    let buf = TTS.get(q);
    if (!buf) {
      const u = 'https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=' + encodeURIComponent(q);
      const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://translate.google.com/' } });
      if (!r.ok) return res.status(502).end();
      buf = Buffer.from(await r.arrayBuffer());
      if (TTS.size > 400) TTS.delete(TTS.keys().next().value);
      TTS.set(q, buf);
    }
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=604800' }).send(buf);
  } catch (e) { res.status(502).end(); }
});
const server = http.createServer(app);
const io = new Server(server);

/* ---------- Cấu hình ---------- */
const BET = 1000;          // 1 điểm = 1.000 xu
const DAILY = 50000;       // vốn ngày và quà điểm danh
const START = 50000;       // vốn người mới
const TURN_MS = { tl: 25000, xd: 20000, ct: 20000, bc: 15000, bn: 90000, dm: 20000 };
const SECRET = process.env.SECRET || 'doi-chuoi-nay-trong-bien-SECRET';
const BOTS = ['Tí', 'Tèo', 'Bin', 'Na', 'Sóc', 'Mít', 'Bơ'];

const tables = new Map(); // id -> bàn
const wallets = new Map(); // tok -> ví
const clean = (s, n = 16) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const newCode = () => { let id; do { id = String(1000 + Math.floor(Math.random() * 9000)); } while (tables.has(id)); return id; };
const newId = () => { let id; do { id = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.random() * 31 | 0]).join(''); } while (tables.has(id)); return id; };
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // ngày giờ Việt Nam

/* ---------- Tài khoản: tên + PIN 4 số, lưu MongoDB (nếu có MONGODB_URI) ---------- */
let MongoClient = null; try { ({ MongoClient } = require('mongodb')); } catch (e) { }
const DB = { users: null };
const memUsers = new Map();
async function dbInit() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !MongoClient) { console.log('Chưa có MONGODB_URI: tài khoản chỉ lưu tạm trong bộ nhớ'); return; }
  try {
    const c = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    await c.connect();
    DB.users = c.db(process.env.MONGODB_DB || 'danhbai').collection('users');
    console.log('Đã nối kho dữ liệu');
  } catch (e) { console.error('Không nối được kho dữ liệu:', e.message); }
}
dbInit();
const nameKey = s => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
async function getUser(key) { return DB.users ? DB.users.findOne({ _id: key }) : (memUsers.get(key) || null); }
async function addUser(u) {
  if (DB.users) { try { await DB.users.insertOne(u); return true; } catch (e) { if (e.code === 11000) return false; throw e; } }
  if (memUsers.has(u._id)) return false; memUsers.set(u._id, u); return true;
}
async function saveUser(key, set) { if (DB.users) await DB.users.updateOne({ _id: key }, { $set: set }); else { const u = memUsers.get(key); if (u) Object.assign(u, set); } }
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const accToken = u => Buffer.from(u._id).toString('base64url') + '.' + crypto.createHmac('sha256', SECRET).update('acc|' + u._id + '|' + u.pin).digest('base64url');
async function userFromToken(t) {
  const [a, b] = String(t || '').split('.'); if (!a || !b) return null;
  let key; try { key = Buffer.from(a, 'base64url').toString(); } catch (e) { return null; }
  const u = await getUser(key); if (!u) return null;
  const ok = crypto.createHmac('sha256', SECRET).update('acc|' + u._id + '|' + u.pin).digest('base64url');
  return ok.length === b.length && crypto.timingSafeEqual(Buffer.from(ok), Buffer.from(b)) ? u : null;
}
const fails = new Map(); // chặn đoán PIN: sai 5 lần khóa 10 phút
function saveWallet(w) {
  if (!w || !w.acc) return;
  clearTimeout(w.st);
  w.st = setTimeout(() => saveUser(w.acc, { c: w.c, d: w.d, v: w.v, games: w.games || 0, win: w.win || 0, chops: w.chops || 0, wk: w.wk || '', wch: w.wch || 0, seen: new Date() }).catch(e => console.error('Lưu ví lỗi', e.message)), 400);
}
const weekKey = () => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
function walletFromUser(u) {
  const tok = 'u:' + u._id;
  if (wallets.has(tok)) return wallets.get(tok);
  const w = { id: tok, c: Math.max(0, Math.floor(u.c || 0)), d: u.d || '', v: u.v || '', acc: u._id, name: u.name, games: u.games || 0, win: u.win || 0, chops: u.chops || 0, wk: u.wk || '', wch: u.wch || 0 };
  wallets.set(tok, w); return w;
}

/* ---------- Ví xu (ký HMAC để không sửa được) ---------- */
const sign = w => crypto.createHmac('sha256', SECRET).update(JSON.stringify([w.id, w.c, w.d, w.v])).digest('base64url');
function loadWallet(tok, blob) {
  if (wallets.has(tok)) return wallets.get(tok);
  let w = null;
  if (blob && blob.w && blob.w.id === tok && typeof blob.s === 'string' && sign(blob.w) === blob.s) {
    const b = blob.w; w = { id: tok, c: Math.max(0, Math.floor(Number(b.c) || 0)), d: String(b.d || ''), v: String(b.v || '') };
  }
  if (!w) w = { id: tok, c: START, d: '', v: today(), fresh: true };
  wallets.set(tok, w);
  return w;
}
function dailyTopUp(w) { // vốn ngày: lần đầu vào mỗi ngày, ví dưới 50.000 thì bù lên 50.000
  if (w.v === today()) return 0;
  w.v = today();
  if (w.c < DAILY) { const add = DAILY - w.c; w.c = DAILY; return add; }
  return 0;
}
function pushWallet(tok, note) {
  const w = wallets.get(tok); if (!w) return;
  saveWallet(w);
  const pub = { id: w.id, c: w.c, d: w.d, v: w.v };
  for (const s of io.sockets.sockets.values()) if (s.data.tok === tok) s.emit('wallet', { w: pub, s: sign(pub), canCheck: w.d !== today(), note: note || '' });
}

/* ---------- Ẩn bài người khác ---------- */
function redact(gid, g, me) {
  const st = JSON.parse(JSON.stringify(g));
  const hide = (h, i) => (i === me ? h : h.map(() => -1));
  if (gid === 'tl' && !st.over) st.hands = st.hands.map(hide);
  if (gid === 'xd') { delete st.d; if (!st.over) { st.hands = st.hands.map(hide); st.dl = st.dl.map(() => -1); } }
  if (gid === 'bc') st.hands = st.hands.map((h, i) => (st.open[i] || st.over ? h : hide(h, i)));
  if (gid === 'ct') {
    st.hands = st.hands.map(hide);
    const fold = t => (t.u ? t : { ...t, c: -1 });
    st.trick = st.trick.map(fold);
    if (st.last) st.last.t = st.last.t.map(fold);
  }
  if (gid === 'dm' && !st.over) { st.hands = st.hands.map(hide); st.bone = st.bone.map(() => -1); }
  if (gid === 'bn' && !st.over) { st.hands = st.hands.map(hide); st.arr = st.arr.map((a, i) => (i === me ? a : a ? 1 : null)); }
  return st;
}

function summary(t) {
  return { id: t.id, gid: t.gid, game: GAMES[t.gid].name, title: t.title, seats: t.seats,
    humans: t.players.filter(p => !p.bot && !p.away).length, host: t.players[0] ? t.players[0].nm : '',
    playing: !!t.g, watchers: t.watch.size };
}
const listTables = () => [...tables.values()].filter(t => !t.priv && !t.hidden).map(summary).filter(t => t.humans > 0);
function lobbyUpdate() { io.to('lobby').emit('tables', listTables()); }
const hostIndex = t => t.players.findIndex(p => !p.bot && !p.away && p.sid);

/* ---------- Cộng điểm và trả xu khi hết ván ---------- */
function tally(t) {
  if (!t.g || !t.g.over || t.scored === t.rnd) return;
  t.scored = t.rnd;
  const p = GAMES[t.gid].points(t.g) || [];
  t.score = t.players.map((_, i) => (t.score[i] || 0) + (p[i] || 0));
  t.money = t.players.map((pl, i) => {
    let d = (p[i] || 0) * BET;
    if (!pl.bot || pl.away) {
      const w = pl.tok && wallets.get(pl.tok);
      if (w) { if (d < 0) d = -Math.min(-d, w.c); w.c += d; if (w.acc) { w.games = (w.games || 0) + 1; if (d > 0) w.win = (w.win || 0) + 1; } pushWallet(pl.tok); }
    }
    return d;
  });
  t.earn = t.players.map((_, i) => (t.earn[i] || 0) + t.money[i]);
  t.streak = t.players.map((_, i) => t.money[i] > 0 ? (t.streak[i] || 0) + 1 : 0);
}
function badges(t) {
  const n = t.players.length, out = Array.from({ length: n }, () => []);
  const top = a => { let b = -1, v = 0, tie = false; for (let i = 0; i < n; i++) { const x = a[i] || 0; if (x > v) { v = x; b = i; tie = false; } else if (x && x === v) tie = true; } return tie ? -1 : b; };
  for (let i = 0; i < n; i++) if ((t.streak[i] || 0) >= 2) out[i].push('Đang đỏ x' + t.streak[i]);
  const k = top(t.chops); if (k >= 0) out[k].push('Vua chặt heo');
  const v = top(t.chopped); if (v >= 0) out[v].push('Nạn nhân số 1');
  return out;
}
function resetSeat(t, i) { t.streak[i] = 0; t.chops[i] = 0; t.chopped[i] = 0; }
function applyAct(t, i, a) {
  const G = GAMES[t.gid], prev = t.gid === 'tl' ? t.g.cur : null;
  const e = G.apply(t.g, i, a);
  if (!e && t.gid === 'tl' && t.g.cur && t.g.cur !== prev && t.g.cur.chop) {
    t.chops[i] = (t.chops[i] || 0) + 1; const f = t.g.cur.chop.from; t.chopped[f] = (t.chopped[f] || 0) + 1;
    const w = t.players[i].tok && wallets.get(t.players[i].tok);
    if (w && w.acc) { w.chops = (w.chops || 0) + 1; const wk = weekKey(); if (w.wk !== wk) { w.wk = wk; w.wch = 0; } w.wch++; saveWallet(w); }
  }
  return e;
}

function send(t) {
  const left = t.deadline ? Math.max(0, t.deadline - Date.now()) : 0;
  const base = { id: t.id, gid: t.gid, title: t.title, seats: t.seats, rnd: t.rnd, priv: !!t.priv, bet: BET,
    players: t.players.map(p => ({ nm: p.nm, bot: p.bot, away: !!p.away })), playing: !!t.g,
    score: t.score || [], earn: t.earn || [], money: t.money || [], left, turnMs: TURN_MS[t.gid], bd: badges(t), auto: !!t.autoAt, cai: t.cai >= 0 ? t.cai : -1 };
  t.players.forEach((p, i) => {
    if (!p.sid) return;
    io.to(p.sid).emit('state', { ...base, me: i, host: i === hostIndex(t), g: t.g ? redact(t.gid, t.g, i) : null });
  });
  for (const sid of t.watch) io.to(sid).emit('state', { ...base, me: -1, host: false, g: t.g ? redact(t.gid, t.g, -1) : null });
}

/* ---------- Máy đánh + đồng hồ lượt ---------- */
function step(t) { // gọi sau mỗi thay đổi
  tally(t);
  clearTimeout(t.timer); clearTimeout(t.clock); clearTimeout(t.auto); t.deadline = 0; t.autoAt = 0;
  if (t.g && !t.g.over) {
    const G = GAMES[t.gid], w = G.wait(t.g);
    const b = w.find(i => t.players[i].bot);
    const humans = w.filter(i => !t.players[i].bot);
    if (humans.length) {
      const ms = TURN_MS[t.gid];
      t.deadline = Date.now() + ms;
      t.clock = setTimeout(() => { // hết giờ: máy đánh thay
        if (!tables.has(t.id) || !t.g || t.g.over) return;
        for (const i of G.wait(t.g).filter(i => !t.players[i].bot)) {
          let e = applyAct(t, i, G.bot(t.g, i));
          if (e && t.gid === 'tl') e = applyAct(t, i, { t: 'pass' });
        }
        step(t);
      }, ms + 300);
      // Tiến lên: không có bài chặn thì tự bỏ lượt
      if (t.gid === 'tl' && t.g.cur && !G.canBeat(t.g, humans[0])) {
        const who = humans[0], cur = t.g.cur;
        t.autoAt = Date.now() + 1500;
        t.auto = setTimeout(() => {
          if (!tables.has(t.id) || !t.g || t.g.over || t.g.turn !== who || t.g.cur !== cur) return;
          if (!applyAct(t, who, { t: 'pass' })) step(t);
        }, 1500);
      }
    }
    if (b != null) {
      t.timer = setTimeout(() => {
        if (!tables.has(t.id) || !t.g || t.g.over) return;
        let e = applyAct(t, b, G.bot(t.g, b));
        if (e && t.gid === 'tl') e = applyAct(t, b, { t: 'pass' });
        if (e) { console.warn('bot lỗi', t.gid, e); return; }
        step(t);
      }, t.gid === 'bc' || t.gid === 'bn' ? 600 : 1000);
    }
  }
  send(t);
  if (t.g && t.g.over) lobbyUpdate();
}

function startRound(t) {
  const G = GAMES[t.gid];
  if (!t.g) {
    while (t.players.length < t.seats) t.players.push({ nm: BOTS[t.players.length - 1] || 'Máy', bot: true, sid: null });
    if (!(t.cai >= 0 && t.cai < t.players.length)) t.cai = -1;
    t.g = G.init(t.players.length, null, { cai: t.cai });
  } else {
    for (const sid of [...t.watch]) { // người đang xem ngồi vào chỗ của máy
      const i = t.players.findIndex(p => p.bot && !p.away);
      if (i < 0) break;
      const s = io.sockets.sockets.get(sid);
      if (!s) { t.watch.delete(sid); continue; }
      const w = wallets.get(s.data.tok);
      if (!w || w.c < BET) continue;
      t.players[i] = { nm: s.data.name, bot: false, sid, tok: s.data.tok }; resetSeat(t, i);
      t.watch.delete(sid);
    }
    if (!(t.cai >= 0 && t.cai < t.players.length)) t.cai = -1;
    t.g = G.init(t.players.length, t.g, { cai: t.cai });
  }
  t.rnd++; t.money = [];
  step(t); lobbyUpdate();
}

function leaveTable(socket) {
  const t = tables.get(socket.data.table);
  socket.data.table = null;
  if (!t) return;
  socket.leave('t:' + t.id);
  t.watch.delete(socket.id);
  const i = t.players.findIndex(p => p.sid === socket.id);
  if (i >= 0) {
    if (t.g && !t.g.over) { const p = t.players[i]; p.sid = null; p.bot = true; p.away = true; }
    else if (t.g) { const p = t.players[i]; t.players[i] = { nm: BOTS[i % BOTS.length], bot: true, sid: null }; p.sid = null; resetSeat(t, i); }
    else { t.players.splice(i, 1); [t.streak, t.chops, t.chopped].forEach(a => a.splice(i, 1)); if (t.cai === i) t.cai = -1; else if (t.cai > i) t.cai--; }
  }
  const alive = t.players.some(p => p.sid) || t.watch.size;
  if (!alive) {
    clearTimeout(t.timer); clearTimeout(t.clock); clearTimeout(t.auto);
    if (t.g && !t.g.over && t.players.some(p => p.away)) { // giữ bàn 2 phút cho người rớt mạng
      clearTimeout(t.die);
      t.die = setTimeout(() => { if (!t.players.some(p => p.sid) && !t.watch.size) { clearTimeout(t.timer); clearTimeout(t.clock); clearTimeout(t.auto); tables.delete(t.id); lobbyUpdate(); } }, 120000);
      step(t);
    } else tables.delete(t.id);
  } else step(t);
  lobbyUpdate();
}

function chatLog(socket, t) { socket.emit('chatlog', (t.chat || []).slice(-40)); }

function seatOrWatch(socket, t) {
  socket.join('t:' + t.id);
  socket.data.table = t.id; chatLog(socket, t);
  const w = wallets.get(socket.data.tok);
  if (!t.g && t.players.length < t.seats && w && w.c >= BET) {
    t.players.push({ nm: socket.data.name, bot: false, sid: socket.id, tok: socket.data.tok });
  } else {
    t.watch.add(socket.id);
    if (w && w.c < BET) socket.emit('toast', 'Ví dưới 1.000 xu nên bạn đang xem. Điểm danh để nhận thêm xu nhé.');
  }
}

io.on('connection', socket => {
  socket.data.name = 'Khách';
  socket.data.tok = '';

  socket.on('hello', async (d = {}) => {
    let tok = clean(d.tok, 40), w = null, u = null;
    if (d.acc) { try { u = await userFromToken(d.acc); } catch (e) { console.error('Đọc tài khoản lỗi', e.message); } }
    if (d.acc && !u) socket.emit('acc', null);
    if (u) {
      tok = 'u:' + u._id; socket.data.name = u.name; socket.data.acc = u._id;
      w = walletFromUser(u); socket.emit('acc', { name: u.name });
    } else {
      socket.data.name = clean(d.name) || 'Khách'; socket.data.acc = null;
      if (!tok || tok.startsWith('u:')) return;
      w = loadWallet(tok, d.wallet);
    }
    socket.data.tok = tok;
    const add = dailyTopUp(w);
    const note = w.fresh ? 'Chào bạn mới! Bạn được tặng 50.000 xu vốn.' : add ? `Vốn ngày: được bù ${add.toLocaleString('vi-VN')} xu.` : '';
    delete w.fresh;
    pushWallet(tok, note);
    if (!socket.data.table) { // quay lại bàn cũ nếu vừa rớt mạng
      for (const t of tables.values()) {
        const p = t.players.find(x => x.away && x.tok === tok);
        if (p) {
          p.sid = socket.id; p.bot = false; p.away = false; p.nm = socket.data.name; clearTimeout(t.die);
          socket.join('t:' + t.id); socket.data.table = t.id; chatLog(socket, t);
          step(t); lobbyUpdate(); break;
        }
      }
    }
  });

  socket.on('register', async (d = {}, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const name = clean(d.name), key = nameKey(name), pin = String(d.pin || '');
    if (name.length < 2) return cb('Tên cần từ 2 ký tự');
    if (!/^\d{4}$/.test(pin)) return cb('Mã PIN gồm đúng 4 chữ số');
    if (socket.data.acc) return cb('Bạn đang đăng nhập rồi');
    const old = !socket.data.acc && wallets.get(socket.data.tok); // mang xu của khách sang tài khoản mới
    const salt = crypto.randomBytes(12).toString('hex');
    const u = { _id: key, name, salt, pin: pinHash(pin, salt), c: old ? Math.max(START, old.c) : START, d: old ? old.d : '', v: today(), created: new Date(), seen: new Date() };
    try { if (!(await addUser(u))) return cb('Tên này đã có người đăng ký, chọn tên khác nhé'); }
    catch (e) { console.error('Đăng ký lỗi', e.message); return cb('Máy chủ đang bận, thử lại sau nhé'); }
    if (old) { old.c = 0; old.d = today(); } // xu đã chuyển sang tài khoản
    cb(null, { token: accToken(u), name });
  });

  socket.on('login', async (d = {}, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const key = nameKey(clean(d.name)), pin = String(d.pin || '');
    const f = fails.get(key);
    if (f && f.n >= 5 && Date.now() < f.until) return cb('Sai PIN nhiều lần, thử lại sau ' + Math.ceil((f.until - Date.now()) / 60000) + ' phút');
    let u = null; try { u = await getUser(key); } catch (e) { return cb('Máy chủ đang bận, thử lại sau nhé'); }
    if (!u || !/^\d{4}$/.test(pin) || pinHash(pin, u.salt) !== u.pin) {
      const g = f && Date.now() < f.until ? f : { n: 0 }; g.n++; g.until = Date.now() + 600000; fails.set(key, g);
      return cb(u ? 'Sai mã PIN' : 'Chưa có tài khoản tên này');
    }
    fails.delete(key);
    cb(null, { token: accToken(u), name: u.name });
  });

  socket.on('checkin', (cb = () => {}) => {
    const w = wallets.get(socket.data.tok);
    if (!w) return cb('Chưa kết nối xong, thử lại nhé');
    if (w.d === today()) return cb('Hôm nay bạn đã điểm danh rồi');
    w.d = today(); w.c += DAILY;
    pushWallet(w.id, 'Điểm danh thành công: +50.000 xu');
    cb(null);
  });

  socket.on('lobby', () => { socket.join('lobby'); socket.emit('tables', listTables()); });

  socket.on('create', (d = {}, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const G = GAMES[d.gid];
    if (!G || !Object.hasOwn(GAMES, d.gid)) return cb('Không có game này');
    const w = wallets.get(socket.data.tok);
    if (!w) return cb('Chưa kết nối xong, thử lại nhé');
    if (w.c < BET) return cb('Ví dưới 1.000 xu. Điểm danh hoặc chờ vốn ngày mai nhé.');
    if (socket.data.table) leaveTable(socket);
    const seats = Math.max(Math.max(G.min, d.priv ? 1 : 2), Math.min(G.max, Number(d.seats) || G.def));
    const t = { id: d.priv ? newId() : newCode(), gid: d.gid, priv: !!d.priv, hidden: !d.priv && !!d.hidden, title: clean(d.title, 30) || (d.priv ? 'Chơi với máy' : 'Bàn của ' + socket.data.name), seats,
      players: [], watch: new Set(), g: null, rnd: 0, timer: 0, clock: 0, score: [], earn: [], money: [], scored: -1, streak: [], chops: [], chopped: [], cai: d.priv && d.gid === 'xd' && d.cai === 0 ? 0 : -1 };
    tables.set(t.id, t);
    seatOrWatch(socket, t);
    cb(null, t.id);
    if (t.priv) startRound(t); else { send(t); lobbyUpdate(); }
  });

  socket.on('join', (d = {}, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(clean(d.id, 8).toLowerCase());
    if (!t || t.priv) return cb('Bàn này không còn nữa');
    if (socket.data.table === t.id) return cb(null, t.id);
    if (socket.data.table) leaveTable(socket);
    seatOrWatch(socket, t);
    cb(null, t.id); send(t); lobbyUpdate();
  });

  socket.on('leave', () => leaveTable(socket));

  socket.on('seats', n => {
    const t = tables.get(socket.data.table);
    if (!t || t.g || hostIndex(t) !== t.players.findIndex(p => p.sid === socket.id)) return;
    const G = GAMES[t.gid];
    t.seats = Math.max(G.min, t.players.length, Math.min(G.max, Number(n) || G.def));
    send(t); lobbyUpdate();
  });

  socket.on('start', (cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(socket.data.table);
    if (!t) return cb('Không ở bàn nào');
    const me = t.players.findIndex(p => p.sid === socket.id);
    if (me < 0 || me !== hostIndex(t)) return cb('Chỉ chủ bàn mới chia bài được');
    if (t.g && !t.g.over) return cb('Ván đang chơi');
    cb(null); startRound(t);
  });

  socket.on('act', (a, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(socket.data.table);
    if (!t || !t.g) return cb('Chưa bắt đầu ván');
    const i = t.players.findIndex(p => p.sid === socket.id);
    if (i < 0) return cb('Bạn đang xem, không có chỗ ngồi');
    if (!a || typeof a !== 'object') return cb('Thao tác không hợp lệ');
    let e;
    try { e = applyAct(t, i, a); } catch (err) { e = 'Thao tác không hợp lệ'; }
    cb(e || null);
    if (!e) step(t);
  });

  socket.on('top', async (cb = () => {}) => {
    if (typeof cb !== 'function') return;
    try {
      const wk = weekKey();
      let list;
      if (DB.users) list = await DB.users.find({}, { projection: { name: 1, c: 1, win: 1, games: 1, wk: 1, wch: 1 } }).sort({ c: -1 }).limit(200).toArray();
      else list = [...memUsers.values()];
      const live = u => { const w = wallets.get('u:' + u._id); return w ? { name: u.name, c: w.c, win: w.win || 0, games: w.games || 0, wk: w.wk, wch: w.wch || 0 } : { name: u.name, c: u.c || 0, win: u.win || 0, games: u.games || 0, wk: u.wk, wch: u.wch || 0 }; };
      for (const w of wallets.values()) if (w.acc && !list.some(u => u._id === w.acc)) list.push({ _id: w.acc, name: w.name || w.acc });
      const L = list.map(live);
      cb(null, {
        rich: [...L].sort((a, b) => b.c - a.c).slice(0, 10).map(x => ({ name: x.name, v: x.c })),
        chop: L.filter(x => x.wk === wk && x.wch > 0).sort((a, b) => b.wch - a.wch).slice(0, 10).map(x => ({ name: x.name, v: x.wch })),
        win: L.filter(x => x.win > 0).sort((a, b) => b.win - a.win).slice(0, 10).map(x => ({ name: x.name, v: x.win, g: x.games }))
      });
    } catch (e) { console.error('Bảng xếp hạng lỗi', e.message); cb('Chưa tải được bảng xếp hạng'); }
  });

  socket.on('switch', (gid, cb = () => {}) => {
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(socket.data.table);
    if (!t) return cb('Không ở bàn nào');
    const me = t.players.findIndex(p => p.sid === socket.id);
    if (me < 0 || me !== hostIndex(t)) return cb('Chỉ chủ bàn mới đổi game được');
    if (t.g && !t.g.over) return cb('Chờ hết ván rồi hãy đổi game');
    const G = GAMES[gid];
    if (!G || !Object.hasOwn(GAMES, gid)) return cb('Không có game này');
    clearTimeout(t.timer); clearTimeout(t.clock); clearTimeout(t.auto);
    const keep = t.players.filter(p => !p.bot && !p.away && p.sid);
    t.gid = gid; t.g = null; t.cai = -1; t.players = keep; t.rnd = 0; t.scored = -1; t.money = []; t.score = [];
    t.earn = keep.map(p => 0); t.streak = []; t.chops = []; t.chopped = [];
    t.seats = Math.max(G.min, Math.min(G.max, Math.max(keep.length, t.seats)));
    if (keep.length > G.max) { // dư người thì cho người sau xem
      for (const p of keep.slice(G.max)) t.watch.add(p.sid);
      t.players = keep.slice(0, G.max); t.earn = t.players.map(() => 0);
    }
    cb(null);
    if (t.priv) startRound(t); else { send(t); lobbyUpdate(); }
  });

  socket.on('cai', (v, cb = () => {}) => { // Xì dách: chọn người làm cái (-1 = máy)
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(socket.data.table);
    if (!t || t.gid !== 'xd') return cb('Chỉ xì dách mới chọn nhà cái');
    if (t.players.findIndex(p => p.sid === socket.id) < 0) return cb('Bạn đang xem, không chọn được');
    if (t.g && !t.g.over) return cb('Chờ hết ván rồi hãy đổi nhà cái');
    v = Number(v);
    if (!Number.isInteger(v) || v < -1 || v >= Math.max(t.players.length, t.seats)) return cb('Lựa chọn không hợp lệ');
    t.cai = v; cb(null); send(t);
  });

  socket.on('emote', k => {
    const t = tables.get(socket.data.table); k = Number(k);
    if (!t || !(k >= 0 && k < 12)) return;
    const i = t.players.findIndex(p => p.sid === socket.id); if (i < 0) return;
    const now = Date.now(); if (now - (socket.data.emo || 0) < 1200) return; socket.data.emo = now;
    io.to('t:' + t.id).emit('emote', { i, k });
  });

  socket.on('chat', (txt, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const t = tables.get(socket.data.table); if (!t) return cb('Không ở bàn nào');
    txt = String(txt || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!txt) return cb('Chưa có nội dung');
    const now = Date.now(); if (now - (socket.data.chat || 0) < 1000) return cb('Gõ chậm lại chút nha'); socket.data.chat = now;
    const i = t.players.findIndex(p => p.sid === socket.id);
    const m = { i, n: String(socket.data.name || 'Khách').slice(0, 24), t: txt, at: now };
    (t.chat = t.chat || []).push(m); if (t.chat.length > 40) t.chat.splice(0, t.chat.length - 40);
    cb(null); io.to('t:' + t.id).emit('chat', m);
  });

  socket.on('bomb', (d, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const ITEMS = ['bomb', 'egg', 'zap', 'heart', 'tom', 'beer', 'dep', 'water'];
    let to = d, k = 'bomb';
    if (d && typeof d === 'object') { to = d.to; k = ITEMS.includes(d.k) ? d.k : 'bomb'; }
    const t = tables.get(socket.data.table); to = Number(to);
    if (!t) return cb('Không ở bàn nào');
    const i = t.players.findIndex(p => p.sid === socket.id); if (i < 0) return cb('Bạn đang xem, không ném được');
    if (!(Number.isInteger(to) && to >= 0 && to < t.players.length) || to === i || !t.players[to]) return cb('Chọn người khác để ném');
    const now = Date.now(), w = 5000 - (now - (socket.data.bomb || 0));
    if (w > 0) return cb('Chờ ' + Math.ceil(w / 1000) + ' giây nữa mới ném tiếp được');
    socket.data.bomb = now; cb(null);
    io.to('t:' + t.id).emit('bomb', { i, to, k });
  });

  socket.on('disconnect', () => leaveTable(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Game bài đang chạy ở cổng ' + PORT));

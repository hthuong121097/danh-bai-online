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
const TURN_MS = { tl: 25000, xd: 20000, ct: 20000, bc: 15000, bn: 90000 };
const SECRET = process.env.SECRET || 'doi-chuoi-nay-trong-bien-SECRET';
const BOTS = ['Tí', 'Tèo', 'Bin', 'Na', 'Sóc', 'Mít', 'Bơ'];

const tables = new Map(); // id -> bàn
const wallets = new Map(); // tok -> ví
const clean = (s, n = 16) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const newId = () => { let id; do { id = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.random() * 31 | 0]).join(''); } while (tables.has(id)); return id; };
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // ngày giờ Việt Nam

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
  if (gid === 'bn' && !st.over) { st.hands = st.hands.map(hide); st.arr = st.arr.map((a, i) => (i === me ? a : a ? 1 : null)); }
  return st;
}

function summary(t) {
  return { id: t.id, gid: t.gid, game: GAMES[t.gid].name, title: t.title, seats: t.seats,
    humans: t.players.filter(p => !p.bot && !p.away).length, host: t.players[0] ? t.players[0].nm : '',
    playing: !!t.g, watchers: t.watch.size };
}
const listTables = () => [...tables.values()].filter(t => !t.priv).map(summary).filter(t => t.humans > 0);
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
      if (w) { if (d < 0) d = -Math.min(-d, w.c); w.c += d; pushWallet(pl.tok); }
    }
    return d;
  });
  t.earn = t.players.map((_, i) => (t.earn[i] || 0) + t.money[i]);
}

function send(t) {
  const left = t.deadline ? Math.max(0, t.deadline - Date.now()) : 0;
  const base = { id: t.id, gid: t.gid, title: t.title, seats: t.seats, rnd: t.rnd, priv: !!t.priv, bet: BET,
    players: t.players.map(p => ({ nm: p.nm, bot: p.bot, away: !!p.away })), playing: !!t.g,
    score: t.score || [], earn: t.earn || [], money: t.money || [], left, turnMs: TURN_MS[t.gid] };
  t.players.forEach((p, i) => {
    if (!p.sid) return;
    io.to(p.sid).emit('state', { ...base, me: i, host: i === hostIndex(t), g: t.g ? redact(t.gid, t.g, i) : null });
  });
  for (const sid of t.watch) io.to(sid).emit('state', { ...base, me: -1, host: false, g: t.g ? redact(t.gid, t.g, -1) : null });
}

/* ---------- Máy đánh + đồng hồ lượt ---------- */
function step(t) { // gọi sau mỗi thay đổi
  tally(t);
  clearTimeout(t.timer); clearTimeout(t.clock); t.deadline = 0;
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
          let e = G.apply(t.g, i, G.bot(t.g, i));
          if (e && t.gid === 'tl') e = G.apply(t.g, i, { t: 'pass' });
        }
        step(t);
      }, ms + 300);
    }
    if (b != null) {
      t.timer = setTimeout(() => {
        if (!tables.has(t.id) || !t.g || t.g.over) return;
        let e = G.apply(t.g, b, G.bot(t.g, b));
        if (e && t.gid === 'tl') e = G.apply(t.g, b, { t: 'pass' });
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
    t.g = G.init(t.players.length);
  } else {
    for (const sid of [...t.watch]) { // người đang xem ngồi vào chỗ của máy
      const i = t.players.findIndex(p => p.bot && !p.away);
      if (i < 0) break;
      const s = io.sockets.sockets.get(sid);
      if (!s) { t.watch.delete(sid); continue; }
      const w = wallets.get(s.data.tok);
      if (!w || w.c < BET) continue;
      t.players[i] = { nm: s.data.name, bot: false, sid, tok: s.data.tok };
      t.watch.delete(sid);
    }
    t.g = G.init(t.players.length, t.g);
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
    else if (t.g) { const p = t.players[i]; t.players[i] = { nm: BOTS[i % BOTS.length], bot: true, sid: null }; p.sid = null; }
    else t.players.splice(i, 1);
  }
  const alive = t.players.some(p => p.sid) || t.watch.size;
  if (!alive) {
    clearTimeout(t.timer); clearTimeout(t.clock);
    if (t.g && !t.g.over && t.players.some(p => p.away)) { // giữ bàn 2 phút cho người rớt mạng
      clearTimeout(t.die);
      t.die = setTimeout(() => { if (!t.players.some(p => p.sid) && !t.watch.size) { clearTimeout(t.timer); clearTimeout(t.clock); tables.delete(t.id); lobbyUpdate(); } }, 120000);
      step(t);
    } else tables.delete(t.id);
  } else step(t);
  lobbyUpdate();
}

function seatOrWatch(socket, t) {
  socket.join('t:' + t.id);
  socket.data.table = t.id;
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

  socket.on('hello', (d = {}) => {
    socket.data.name = clean(d.name) || 'Khách';
    const tok = clean(d.tok, 40);
    if (!tok) return;
    socket.data.tok = tok;
    const w = loadWallet(tok, d.wallet);
    const add = dailyTopUp(w);
    const note = w.fresh ? 'Chào bạn mới! Bạn được tặng 50.000 xu vốn.' : add ? `Vốn ngày: được bù ${add.toLocaleString('vi-VN')} xu.` : '';
    delete w.fresh;
    pushWallet(tok, note);
    if (!socket.data.table) { // quay lại bàn cũ nếu vừa rớt mạng
      for (const t of tables.values()) {
        const p = t.players.find(x => x.away && x.tok === tok);
        if (p) {
          p.sid = socket.id; p.bot = false; p.away = false; p.nm = socket.data.name; clearTimeout(t.die);
          socket.join('t:' + t.id); socket.data.table = t.id;
          step(t); lobbyUpdate(); break;
        }
      }
    }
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
    const t = { id: newId(), gid: d.gid, priv: !!d.priv, title: clean(d.title, 30) || (d.priv ? 'Chơi với máy' : 'Bàn của ' + socket.data.name), seats,
      players: [], watch: new Set(), g: null, rnd: 0, timer: 0, clock: 0, score: [], earn: [], money: [], scored: -1 };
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
    try { e = GAMES[t.gid].apply(t.g, i, a); } catch (err) { e = 'Thao tác không hợp lệ'; }
    cb(e || null);
    if (!e) step(t);
  });

  socket.on('disconnect', () => leaveTable(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Game bài đang chạy ở cổng ' + PORT));

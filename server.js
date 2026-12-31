// Máy chủ game bài online: sảnh danh sách bàn, vào bàn, chơi theo thời gian thực.
// Chạy: npm install  rồi  npm start   (mặc định cổng 3000)
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { GAMES } = require('./public/games.js');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.send('ok'));
const server = http.createServer(app);
const io = new Server(server);

const BOTS = ['Tí', 'Tèo', 'Bin', 'Na', 'Sóc', 'Mít', 'Bơ'];
const tables = new Map(); // id -> bàn
const clean = (s, n = 16) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const newId = () => { let id; do { id = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.random() * 31 | 0]).join(''); } while (tables.has(id)); return id; };

// Mỗi người chỉ được thấy bài của mình (trừ khi ván đã xong hoặc bài đã lật).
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
const listTables = () => [...tables.values()].map(summary).filter(t => t.humans > 0);
function lobbyUpdate() { io.to('lobby').emit('tables', listTables()); }

function send(t) {
  const base = { id: t.id, gid: t.gid, title: t.title, seats: t.seats, rnd: t.rnd,
    players: t.players.map(p => ({ nm: p.nm, bot: p.bot, away: !!p.away })), playing: !!t.g, score: t.score || [] };
  t.players.forEach((p, i) => {
    if (!p.sid) return;
    io.to(p.sid).emit('state', { ...base, me: i, host: i === hostIndex(t), g: t.g ? redact(t.gid, t.g, i) : null });
  });
  for (const sid of t.watch) io.to(sid).emit('state', { ...base, me: -1, host: false, g: t.g ? redact(t.gid, t.g, -1) : null });
}
function tally(t) { // cộng điểm ván vào bảng điểm của bàn
  if (!t.g || !t.g.over || t.scored === t.rnd) return;
  t.scored = t.rnd;
  const p = GAMES[t.gid].points(t.g) || [];
  t.score = t.players.map((_, i) => (t.score[i] || 0) + (p[i] || 0));
}
const hostIndex = t => t.players.findIndex(p => !p.bot && !p.away && p.sid);

function runBots(t) {
  clearTimeout(t.timer);
  if (!t.g || t.g.over) return;
  const G = GAMES[t.gid];
  const b = G.wait(t.g).find(i => t.players[i].bot);
  if (b == null) return;
  t.timer = setTimeout(() => {
    if (!tables.has(t.id) || !t.g) return;
    let e = G.apply(t.g, b, G.bot(t.g, b));
    if (e && t.gid === 'tl') e = G.apply(t.g, b, { t: 'pass' });
    if (e) { console.warn('bot lỗi', t.gid, e); return; }
    tally(t); send(t); runBots(t);
  }, t.gid === 'bc' || t.gid === 'bn' ? 500 : 900);
}

function leaveTable(socket) {
  const t = tables.get(socket.data.table);
  socket.data.table = null;
  if (!t) return;
  socket.leave('t:' + t.id);
  t.watch.delete(socket.id);
  const i = t.players.findIndex(p => p.sid === socket.id);
  if (i >= 0) {
    if (t.g) { // đang chơi: máy chơi thay, giữ chỗ để người đó quay lại
      const p = t.players[i]; p.sid = null; p.bot = true; p.away = true;
    } else t.players.splice(i, 1);
  }
  if (!t.players.some(p => p.sid) && !t.watch.size) {
    clearTimeout(t.timer);
    if (t.g && t.players.some(p => p.away)) { // giữ bàn 2 phút cho người rớt mạng quay lại
      clearTimeout(t.die);
      t.die = setTimeout(() => { if (!t.players.some(p => p.sid) && !t.watch.size) { tables.delete(t.id); lobbyUpdate(); } }, 120000);
    } else tables.delete(t.id);
  }
  else { send(t); runBots(t); }
  lobbyUpdate();
}

function seatOrWatch(socket, t) {
  socket.join('t:' + t.id);
  socket.data.table = t.id;
  if (!t.g && t.players.length < t.seats) {
    t.players.push({ nm: socket.data.name, bot: false, sid: socket.id, tok: socket.data.tok });
  } else t.watch.add(socket.id);
}

io.on('connection', socket => {
  socket.data.name = 'Khách';
  socket.data.tok = '';

  socket.on('hello', (d = {}) => {
    socket.data.name = clean(d.name) || 'Khách';
    socket.data.tok = clean(d.tok, 40);
    // Quay lại bàn cũ nếu vừa rớt mạng giữa ván
    if (socket.data.tok && !socket.data.table) {
      for (const t of tables.values()) {
        const p = t.players.find(x => x.away && x.tok === socket.data.tok);
        if (p) {
          p.sid = socket.id; p.bot = false; p.away = false; p.nm = socket.data.name; clearTimeout(t.die);
          socket.join('t:' + t.id); socket.data.table = t.id;
          send(t); runBots(t); lobbyUpdate(); break;
        }
      }
    }
  });

  socket.on('lobby', () => { socket.join('lobby'); socket.emit('tables', listTables()); });

  socket.on('create', (d = {}, cb = () => {}) => {
    const G = GAMES[d.gid];
    if (!G || !Object.hasOwn(GAMES, d.gid)) return cb('Không có game này');
    if (socket.data.table) leaveTable(socket);
    const seats = Math.max(G.min, Math.min(G.max, Number(d.seats) || G.def));
    const t = { id: newId(), gid: d.gid, title: clean(d.title, 30) || 'Bàn của ' + socket.data.name, seats, players: [], watch: new Set(), g: null, rnd: 0, timer: 0, score: [], scored: -1 };
    tables.set(t.id, t);
    seatOrWatch(socket, t);
    cb(null, t.id); send(t); lobbyUpdate();
  });

  socket.on('join', (d = {}, cb = () => {}) => {
    const t = tables.get(clean(d.id, 8).toLowerCase());
    if (!t) return cb('Bàn này không còn nữa');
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
    const t = tables.get(socket.data.table);
    if (!t) return cb('Không ở bàn nào');
    const me = t.players.findIndex(p => p.sid === socket.id);
    if (me < 0 || me !== hostIndex(t)) return cb('Chỉ chủ bàn mới bắt đầu được');
    const G = GAMES[t.gid];
    if (!t.g) {
      while (t.players.length < t.seats) t.players.push({ nm: BOTS[t.players.length - 1] || 'Máy', bot: true, sid: null });
      t.g = G.init(t.players.length);
    } else if (t.g.over) {
      // ván mới: người đang xem được ngồi vào chỗ của máy
      for (const sid of [...t.watch]) {
        const i = t.players.findIndex(p => p.bot && !p.away);
        if (i < 0) break;
        const s = io.sockets.sockets.get(sid);
        if (!s) { t.watch.delete(sid); continue; }
        t.players[i] = { nm: s.data.name, bot: false, sid, tok: s.data.tok };
        t.watch.delete(sid);
      }
      t.g = G.init(t.players.length, t.g);
    } else return cb('Ván đang chơi');
    t.rnd++;
    tally(t);
    cb(null); send(t); runBots(t); lobbyUpdate();
  });

  socket.on('act', (a, cb = () => {}) => {
    const t = tables.get(socket.data.table);
    if (!t || !t.g) return cb('Chưa bắt đầu ván');
    const i = t.players.findIndex(p => p.sid === socket.id);
    if (i < 0) return cb('Bạn đang xem, không có chỗ ngồi');
    if (!a || typeof a !== 'object') return cb('Thao tác không hợp lệ');
    let e;
    try { e = GAMES[t.gid].apply(t.g, i, a); } catch (err) { e = 'Thao tác không hợp lệ'; }
    cb(e || null);
    if (!e) { tally(t); send(t); runBots(t); if (t.g.over) lobbyUpdate(); }
  });

  socket.on('disconnect', () => leaveTable(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Game bài đang chạy ở cổng ' + PORT));

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function randInt(n) {
  const buf = new Uint32Array(1), limit = Math.floor(0x100000000 / n) * n;
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return x % n;
}

const { OP } = BG;
let oppName = 'your friend';
let pos = BG.startPos();          // always from your side
let phase = 'idle';               // idle | roll | rolling | move | wait | over
let dice = [], diceLeft = [], aiDice = [], aiDiceLeft = [];
let turnStart = null, history = [], movesMade = [], turnMax = 0, allowedDice = null;
let selected = null, targets = new Map();
let lastAi = [];
let statusText = 'Host a game or join one', statusCls = '';

/* ---------- Helpers ---------- */
const removeOne = (arr, v) => { const i = arr.indexOf(v); return arr.slice(0, i).concat(arr.slice(i + 1)); };
const d6 = () => 1 + randInt(6);
const toBoard = m => [m[0] === 25 ? 25 : 25 - m[0], m[1] === 0 ? 0 : 25 - m[1], m[2], m[3]];
function setStatus(t, cls) { statusText = t; statusCls = cls || ''; }

// Single moves you can make now that still allow a full legal play.
function singles(p, left, used) {
  const res = [];
  if (used >= turnMax) return res;
  for (const d of new Set(left)) {
    if (turnMax === 1 && allowedDice && !allowedDice.has(d)) continue;
    const rest = removeOne(left, d);
    for (let s = 25; s >= 1; s--) {
      if (!p[s]) continue;
      const t = BG.target(p, s, d);
      if (t < 0) continue;
      const { q, hit } = BG.applyMove(p, s, t);
      if (used + 1 + BG.maxUsable(q, rest) !== turnMax) continue;
      res.push({ s, t, d, hit, q, rest });
    }
  }
  return res;
}
// Everywhere the checker on point s can reach this turn, with the moves to get there.
function targetsFrom(s) {
  const out = new Map();
  const queue = [{ p: pos, left: diceLeft, used: movesMade.length, at: s, path: [] }];
  while (queue.length) {
    const st = queue.shift();
    for (const m of singles(st.p, st.left, st.used)) {
      if (m.s !== st.at) continue;
      const path = st.path.concat([m]);
      if (!out.has(m.t)) out.set(m.t, path);
      if (m.t >= 1) queue.push({ p: m.q, left: m.rest, used: st.used + 1, at: m.t, path });
    }
  }
  return out;
}
const moveComplete = () => phase === 'move' && singles(pos, diceLeft, movesMade.length).length === 0;

/* ---------- Game flow ---------- */
async function rollAnim(setter, finalVals) {
  for (let i = 0; i < 7; i++) { setter(finalVals.map(() => d6())); render(); await sleep(55); }
  setter(finalVals); render();
}
function rollHuman() { if (phase === 'roll') onlineRoll(); }

function startMove(a, b) {
  dice = [a, b];
  diceLeft = BG.diceFor(a, b);
  turnStart = pos.slice();
  history = []; movesMade = []; selected = null; targets = new Map();
  const plays = BG.genPlays(pos, diceLeft);
  turnMax = plays.length ? plays[0].moves.length : 0;
  allowedDice = turnMax === 1 ? new Set(plays.map(p => p.moves[0][2])) : null;
  phase = 'move';
  if (!turnMax) {
    setStatus(`You rolled ${a}-${b} but can't move: every landing spot is blocked.`, 'lose');
    render();
    setTimeout(() => { if (phase === 'move' && !turnMax) endHumanTurn(); }, 2200);
    return;
  }
  setStatus(`You rolled ${a}-${b}${a === b ? ' (doubles: four moves)' : ''}. Click a checker to move it.`);
  render();
}

function doMoves(path) {
  for (const m of path) {
    history.push({ pos, diceLeft, movesMade: movesMade.slice() });
    pos = m.q;
    diceLeft = m.rest;
    movesMade.push([m.s, m.t, m.d, m.hit]);
  }
  selected = null; targets = new Map();
  lastAi = [];
  if (moveComplete()) setStatus('Move finished. Press Done, or Undo to change it.');
  else setStatus(`Dice left: ${diceLeft.join(', ')}`);
  render();
}

function undo() {
  if (phase !== 'move' || !history.length) return;
  const h = history.pop();
  pos = h.pos; diceLeft = h.diceLeft; movesMade = h.movesMade;
  selected = null; targets = new Map();
  setStatus(movesMade.length ? `Dice left: ${diceLeft.join(', ')}` : `You rolled ${dice[0]}-${dice[1]}. Click a checker to move it.`);
  render();
}

function endHumanTurn() { if (phase === 'move' && moveComplete()) onlineDone(); }

/* ---------- Drawing ---------- */
const W = 60, LX = 20, RX = 440, TOP = 30, BOT = 610, PH = 240, R = 25, MID = 320;
function pointX(i) {
  if (i >= 13) return (i <= 18 ? LX + (i - 13) * W : RX + (i - 19) * W) + W / 2;
  return (i >= 7 ? LX + (12 - i) * W : RX + (6 - i) * W) + W / 2;
}
const isTop = i => i >= 13;
function stackY(i, k, n) {
  const step = n > 5 ? (PH - 2 * R) / (n - 1) : 2 * R;
  return isTop(i) ? TOP + R + k * step : BOT - R - k * step;
}
// Where an arrow should start or end for a point (side: 'me' or 'them' for bar/off).
function anchorXY(i, side) {
  if (i === 25) return [410, side === 'me' ? MID - 60 : MID + 60];
  if (i === 0) return [865, side === 'me' ? 470 : 170];
  return [pointX(i), isTop(i) ? TOP + 95 : BOT - 95];
}
// The host plays white and the guest black, so the two screens are easy to tell apart.
const myLight = () => !(online && online.role === 'guest');
const shortName = n => (n.length > 9 ? n.slice(0, 8) + '…' : n).toUpperCase();
function checker(x, y, mine, extra = '') {
  return mine === myLight()
    ? `<g ${extra}><circle cx="${x}" cy="${y}" r="${R - 1}" fill="#f6f1e4" stroke="#b5a580" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${R - 9}" fill="none" stroke="#d9ccab" stroke-width="2"/></g>`
    : `<g ${extra}><circle cx="${x}" cy="${y}" r="${R - 1}" fill="#26262b" stroke="#000" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${R - 9}" fill="none" stroke="#4a4a52" stroke-width="2"/></g>`;
}
function die(x, y, v, size, faded, dark) {
  const s = size, pipR = s * 0.09, o = s * 0.26;
  const spots = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[v];
  const fill = dark ? '#26262b' : '#fbf7ee', pip = dark ? '#fbf7ee' : '#1d1d1f';
  return `<g opacity="${faded ? .3 : 1}"><rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="${s * .18}" fill="${fill}" stroke="rgba(0,0,0,.5)" stroke-width="1.5"/>` +
    spots.map(([a, b]) => `<circle cx="${x + a * o}" cy="${y + b * o}" r="${pipR}" fill="${pip}"/>`).join('') + '</g>';
}
function arrow(from, to, side, color, dash, label) {
  const [x1, y1] = anchorXY(from, side), [x2, y2] = anchorXY(to, side);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
  const bend = Math.min(80, Math.hypot(dx, dy) * 0.25);
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx - dy / len * bend, cy = my + dx / len * bend;
  const id = color === 'gold' ? 'ahGold' : 'ahGrey';
  const stroke = color === 'gold' ? '#e9c46a' : 'rgba(255,255,255,.55)';
  let s = `<path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}" fill="none" stroke="${stroke}" stroke-width="5" ${dash ? 'stroke-dasharray="10 7"' : ''} marker-end="url(#${id})" stroke-linecap="round"/>`;
  if (label) s += `<circle cx="${cx * .5 + mx * .5}" cy="${cy * .5 + my * .5}" r="12" fill="${stroke}"/><text x="${cx * .5 + mx * .5}" y="${cy * .5 + my * .5 + 4.5}" text-anchor="middle" font-size="13" font-weight="800" fill="#3a2a06">${label}</text>`;
  return s;
}

function render() {
  const svg = $('board');
  let s = `<defs>
    <marker id="ahGold" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e9c46a"/></marker>
    <marker id="ahGrey" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="rgba(255,255,255,.7)"/></marker>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a5a35"/><stop offset="1" stop-color="#5a3519"/></linearGradient>
    <radialGradient id="felt" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#2a7550"/><stop offset="1" stop-color="#174a31"/></radialGradient>
  </defs>`;
  // frame, felt, bar, tray
  s += `<rect x="0" y="0" width="810" height="640" rx="14" fill="url(#wood)"/>`;
  s += `<rect x="${LX}" y="${TOP}" width="360" height="${BOT - TOP}" fill="url(#felt)"/><rect x="${RX}" y="${TOP}" width="360" height="${BOT - TOP}" fill="url(#felt)"/>`;
  s += `<rect x="380" y="${TOP}" width="60" height="${BOT - TOP}" fill="#4a2c16"/>`;
  s += `<rect x="818" y="0" width="102" height="640" rx="14" fill="url(#wood)"/>`;
  s += `<rect x="830" y="${TOP}" width="78" height="270" rx="6" fill="#174a31"/><rect x="830" y="340" width="78" height="270" rx="6" fill="#174a31"/>`;
  s += `<text x="869" y="${TOP + 18}" text-anchor="middle" font-size="11" fill="rgba(255,255,255,.55)" font-weight="700">${esc(shortName(oppName))}</text>`;
  s += `<text x="869" y="${BOT - 8}" text-anchor="middle" font-size="11" fill="rgba(255,255,255,.55)" font-weight="700">YOU</text>`;
  // points + numbers
  const canTarget = selected !== null ? targets : new Map();
  for (let i = 1; i <= 24; i++) {
    const x = pointX(i), top = isTop(i);
    const col = i % 2 ? '#9b1c22' : '#d8c59a';
    const tipY = top ? TOP + PH : BOT - PH, baseY = top ? TOP : BOT;
    s += `<polygon points="${x - W / 2 + 2},${baseY} ${x + W / 2 - 2},${baseY} ${x},${tipY}" fill="${col}"/>`;
    if (canTarget.has(i)) s += `<polygon class="tgt" points="${x - W / 2 + 2},${baseY} ${x + W / 2 - 2},${baseY} ${x},${tipY}" fill="#e9c46a" opacity=".6"/>`;
    s += `<text x="${x}" y="${top ? 20 : 629}" text-anchor="middle" font-size="13" font-weight="700" fill="rgba(255,255,255,.75)">${i}</text>`;
  }
  // checkers on points
  for (let i = 1; i <= 24; i++) {
    const n = pos[i] || pos[OP + i], mine = pos[i] > 0;
    for (let k = 0; k < n; k++) {
      const isSel = mine && selected === i && k === n - 1;
      s += checker(pointX(i), stackY(i, k, n), mine, isSel ? '' : '');
      if (isSel) s += `<circle cx="${pointX(i)}" cy="${stackY(i, k, n)}" r="${R + 2}" fill="none" stroke="#e9c46a" stroke-width="5"/>`;
    }
    if (n > 5) s += `<text x="${pointX(i)}" y="${stackY(i, n - 1, n) + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="${mine === myLight() ? '#3a2a06' : '#fff'}">${n}</text>`;
  }
  // bar
  for (let k = 0; k < pos[25]; k++) {
    const y = MID - R - 8 - k * Math.min(2 * R, 230 / Math.max(1, pos[25]));
    s += checker(410, y, true);
    if (selected === 25 && k === pos[25] - 1) s += `<circle cx="410" cy="${y}" r="${R + 2}" fill="none" stroke="#e9c46a" stroke-width="5"/>`;
  }
  for (let k = 0; k < pos[OP]; k++) s += checker(410, MID + R + 8 + k * Math.min(2 * R, 230 / Math.max(1, pos[OP])), false);
  // borne off
  const offFill = mine => mine === myLight() ? 'fill="#f6f1e4" stroke="#b5a580"' : 'fill="#26262b" stroke="#000"';
  for (let k = 0; k < pos[0]; k++) s += `<rect x="836" y="${BOT - 26 - k * 15}" width="66" height="12" rx="3" ${offFill(true)}/>`;
  for (let k = 0; k < pos[OP + 25]; k++) s += `<rect x="836" y="${TOP + 26 + k * 15}" width="66" height="12" rx="3" ${offFill(false)}/>`;
  if (canTarget.has(0)) s += `<rect class="tgt" x="830" y="340" width="78" height="270" rx="6" fill="none" stroke="#e9c46a" stroke-width="5"/>`;
  // dice
  if (dice.length) {
    const ds = dice.length === 1 ? dice : (dice[0] === dice[1] && phase !== 'opening' && diceLeft.length ? [dice[0], dice[0], dice[0], dice[0]] : dice);
    const used = phase === 'move' ? (ds.length === 4 ? 4 - diceLeft.length : null) : null;
    let leftCopy = diceLeft.slice();
    ds.forEach((v, k) => {
      let faded = false;
      if (phase === 'move') {
        if (ds.length === 4) faded = k < used;
        else { const j = leftCopy.indexOf(v); if (j >= 0) leftCopy.splice(j, 1); else faded = true; }
      }
      const size = ds.length === 4 ? 40 : 48;
      const x = 620 + (k - (ds.length - 1) / 2) * (size + 12);
      s += die(x, MID, v, size, faded, !myLight());
    });
  }
  if (aiDice.length) {
    const oppTurn = phase === 'ai' || phase === 'wait';
    const ds = aiDice.length === 2 && aiDice[0] === aiDice[1] && oppTurn ? [aiDice[0], aiDice[0], aiDice[0], aiDice[0]] : aiDice;
    let leftCopy = aiDiceLeft.slice();
    ds.forEach((v, k) => {
      let faded = false;
      if (oppTurn && aiDiceLeft.length < (ds.length === 4 ? 4 : 2)) {
        if (ds.length === 4) faded = k < 4 - aiDiceLeft.length;
        else { const j = leftCopy.indexOf(v); if (j >= 0) leftCopy.splice(j, 1); else faded = true; }
      }
      const size = ds.length === 4 ? 40 : 48;
      const x = 200 + (k - (ds.length - 1) / 2) * (size + 12);
      s += die(x, MID, v, size, faded, myLight());
    });
  }
  // arrows: your friend's last move
  if (lastAi.length && ['roll', 'rolling', 'move', 'ai', 'wait'].includes(phase)) {
    for (const m of lastAi) s += arrow(m[0], m[1], 'them', 'grey', false);
  }
  // click targets
  for (let i = 1; i <= 24; i++) {
    const x = pointX(i) - W / 2;
    s += `<rect data-pt="${i}" x="${x}" y="${isTop(i) ? TOP : BOT - PH}" width="${W}" height="${PH}" fill="transparent"/>`;
  }
  s += `<rect data-pt="25" x="380" y="${TOP}" width="60" height="${MID - TOP}" fill="transparent"/>`;
  s += `<rect data-pt="0" x="818" y="330" width="102" height="300" fill="transparent"/>`;
  svg.innerHTML = s;

  // controls and text
  $('status').textContent = statusText;
  $('status').className = 'status' + (statusCls ? ' ' + statusCls : '');
  $('rollBtn').disabled = phase !== 'roll';
  $('undoBtn').disabled = phase !== 'move' || !history.length;
  $('doneBtn').disabled = !moveComplete() || (!turnMax);
  $('againBtn').hidden = !(online && phase === 'over');
  const [mine, theirs] = BG.pips(pos);
  $('pips').textContent = phase === 'idle' ? '' : `Pip count (how far each side still has to go): you ${mine} · ${oppName} ${theirs}. Lower is better.`;
  $('matchCol').hidden = !online;
  const ml = myLight(), sw = l => `<span class="sw ${l ? 'l' : 'd'}"></span>`;
  $('vsLine').innerHTML = online && online.state && online.state.stage !== 'waiting'
    ? `${sw(ml)}You (${ml ? 'white' : 'black'}) &nbsp;vs&nbsp; ${sw(!ml)}${esc(oppName)} (${ml ? 'black' : 'white'})` : '';
}

/* ---------- Online play ----------
   Two browsers connect directly (WebRTC via PeerJS; its free cloud server only introduces them).
   The host's browser is the referee: it rolls every die, checks every move and owns the game
   state. Both sides save that state after every change, so either one can leave and come back. */
const ONLINE_KEY = 'backgammon.online', NAME_KEY = 'backgammon.name';
const PEER_PREFIX = 'thegrogster-bg-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
let online = null;          // { role, code, name, token, state, pending }
let peer = null, conn = null, lastHeard = 0, retryTimer = null, dialTimer = null;
let net = 'idle', netMsg = '';
let shownSeq = -1, localTurnId = -1, applyChain = Promise.resolve();

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
/* Everything from the other player's browser (and from an old save) is rebuilt here from known
   fields: numbers must be whole and in range, words must be ones the game uses, and names are
   cleaned. Returns null if anything is wrong, so nothing unexpected can reach the page. */
function cleanState(s) {
  const need = ok => { if (!ok) throw new Error('bad state'); };
  const int = (x, lo, hi) => { need(Number.isInteger(x) && x >= lo && x <= hi); return x; };
  const one = (x, list) => { need(list.includes(x)); return x; };
  const list = (x, lo, hi, f) => { need(Array.isArray(x) && x.length >= lo && x.length <= hi); return Array.from(x, f); };
  const role = x => one(x, ['host', 'guest']), die = x => int(x, 1, 6), BIG = 1e6;
  const moves = x => list(x, 0, 4, m => { need(Array.isArray(m)); return [int(m[0], 1, 25), int(m[1], 0, 25), die(m[2]), m[3] === true]; });
  const entry = e => {
    switch (e.k) {
      case 'game': return { k: 'game', g: int(e.g, 0, BIG) };
      case 'open': return { k: 'open', a: die(e.a), b: die(e.b), first: role(e.first) };
      case 'move': return { k: 'move', by: role(e.by), dice: list(e.dice, 2, 2, die), moves: moves(e.moves) };
      case 'pass': return { k: 'pass', by: role(e.by), dice: list(e.dice, 2, 2, die) };
      case 'end': return { k: 'end', winner: role(e.winner), mult: int(e.mult, 1, 3) };
    }
    need(false);
  };
  try {
    need(s && typeof s === 'object' && s.v === 1 && /^[A-Z0-9]{5}$/.test(s.code));
    const pos = list(s.pos, 52, 52, n => int(n, 0, 15)), total = a => a.reduce((x, y) => x + y, 0);
    need(total(pos.slice(0, 26)) === 15 && total(pos.slice(26)) === 15);
    const stage = one(s.stage, ['waiting', 'roll', 'move', 'over']);
    const out = {
      v: 1, code: String(s.code), seq: int(s.seq, 0, 1e9), turnId: int(s.turnId, 0, 1e9), game: int(s.game, 0, BIG), pos, turn: role(s.turn), stage,
      dice: list(s.dice, stage === 'move' ? 2 : 0, 2, die),
      opening: s.opening === null ? null : { host: die(s.opening.host), guest: die(s.opening.guest) },
      last: s.last === null ? null : { by: role(s.last.by), moves: moves(s.last.moves), dice: list(s.last.dice, 2, 2, die), seq: int(s.last.seq, 0, 1e9) },
      result: s.result === null ? null : { winner: role(s.result.winner), mult: int(s.result.mult, 1, 3) },
      score: { host: int(s.score.host, 0, BIG), guest: int(s.score.guest, 0, BIG) },
      names: { host: cleanName(s.names.host), guest: cleanName(s.names.guest) },
      guestToken: null, log: list(s.log, 0, 210, entry),
    };
    need(stage !== 'over' || out.result);
    return out;
  } catch (e) { return null; }
}
// Is a saved game complete and undamaged?
function goodSave(o) {
  if (!o || typeof o !== 'object' || !/^[A-Z0-9]{5}$/.test(o.code)) return false;
  if (o.role === 'host') return !!cleanState(o.state);
  return o.role === 'guest' && typeof o.token === 'string' && (o.state === null || !!cleanState(o.state));
}
const otherRole = r => r === 'host' ? 'guest' : 'host';
const inviteLink = code => location.origin + location.pathname + '#join=' + code;
function newCode() { let c = ''; for (let i = 0; i < 5; i++) c += CODE_CHARS[randInt(CODE_CHARS.length)]; return c; }
function newToken() { const b = new Uint8Array(12); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); }
function saveOnline() { try { if (online) localStorage.setItem(ONLINE_KEY, JSON.stringify(online)); else localStorage.removeItem(ONLINE_KEY); } catch (e) {} }
function savedName() { try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; } }
function rememberName(n) { try { localStorage.setItem(NAME_KEY, n); } catch (e) {} }
function loadPeerJs() {
  if (window.Peer) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'peerjs.min.js';
    s.onload = res;
    s.onerror = () => rej(new Error('Could not load the networking code.'));
    document.head.appendChild(s);
  });
}
function setNet(n, msg) { net = n; netMsg = msg || ''; renderOnline(); }
function send(msg) { if (conn && conn.open) { try { conn.send(msg); return true; } catch (e) {} } return false; }
const toMine = hostPos => online.role === 'host' ? Int8Array.from(hostPos) : BG.flip(Int8Array.from(hostPos));

/* --- Host: the referee --- */
function blankState(code, name) {
  return { v: 1, code, seq: 0, turnId: 0, game: 0, pos: Array.from(BG.startPos()), turn: 'host', stage: 'waiting',
    dice: [], opening: null, last: null, result: null, score: { host: 0, guest: 0 }, names: { host: name, guest: '' },
    guestToken: null, log: [] };
}
function bump(animate) {
  const st = online.state;
  st.seq++;
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
  saveOnline();
  send({ t: 'state', s: st });
  queueApply(st, animate);
}
function hostNewGame() {
  const st = online.state;
  let a, b;
  do { a = d6(); b = d6(); } while (a === b);
  st.game++;
  st.pos = Array.from(BG.startPos());
  st.opening = { host: a, guest: b };
  st.turn = a > b ? 'host' : 'guest';
  st.stage = 'move';
  st.dice = a > b ? [a, b] : [b, a];
  st.turnId++;
  st.last = null; st.result = null;
  st.log.push({ k: 'game', g: st.game }, { k: 'open', a, b, first: st.turn });
  bump(false);
}
function hostRoll(by, turnId) {
  const st = online.state;
  if (st.turn !== by || st.stage !== 'roll' || (turnId !== undefined && turnId !== st.turnId)) return false;
  st.dice = [d6(), d6()];
  st.stage = 'move';
  bump(false);
  return true;
}
// Check a whole turn's moves against the rules; returns the new position (mover's view) or null.
function validPlay(p, dice, moves) {
  if (!Array.isArray(moves) || moves.length > 4) return null;
  const all = BG.diceFor(dice[0], dice[1]);
  let q = p, rem = all.slice();
  for (const m of moves) {
    if (!Array.isArray(m) || ![m[0], m[1], m[2]].every(Number.isInteger)) return null;
    const [s, t, d] = m, i = rem.indexOf(d);
    if (i < 0 || BG.target(q, s, d) !== t) return null;
    q = BG.applyMove(q, s, t).q;
    rem.splice(i, 1);
  }
  const ok = BG.genPlays(p, all).some(x => BG.key(x.pos) === BG.key(q));
  return ok ? q : null;
}
function hostMove(by, moves, turnId) {
  const st = online.state;
  if (st.stage !== 'move' || st.turn !== by || turnId !== st.turnId) return false;
  const p = by === 'host' ? Int8Array.from(st.pos) : BG.flip(Int8Array.from(st.pos));
  const q = validPlay(p, st.dice, moves);
  if (!q) return false;
  const clean = moves.map(([s, t, d, hit]) => [s, t, d, !!hit]);
  st.pos = Array.from(by === 'host' ? q : BG.flip(q));
  st.last = { by, moves: clean, dice: st.dice.slice(), seq: st.seq + 1 };
  st.log.push(clean.length ? { k: 'move', by, dice: st.dice.slice(), moves: clean } : { k: 'pass', by, dice: st.dice.slice() });
  const res = BG.gameResult(q);
  if (res && res.winner === 'me') {
    st.stage = 'over';
    st.result = { winner: by, mult: res.mult };
    st.score[by] += res.mult;
    st.log.push({ k: 'end', winner: by, mult: res.mult });
  } else {
    st.turn = otherRole(by);
    st.stage = 'roll';
    st.dice = [];
    st.turnId++;
  }
  bump(by !== online.role);
  return true;
}

/* --- Messages --- */
function onData(c, d) {
  if (!online || !d || typeof d !== 'object') return;
  lastHeard = Date.now();
  if (d.t === 'ping') { try { c.send({ t: 'pong' }); } catch (e) {} return; }
  if (d.t === 'pong') return;
  if (online.role === 'host') {
    const st = online.state;
    if (d.t === 'hello') {
      if (typeof d.token !== 'string' || d.token.length < 16 || d.token.length > 64) return;
      if (st.guestToken && st.guestToken !== d.token) { try { c.send({ t: 'full' }); } catch (e) {} setTimeout(() => c.close(), 800); return; }
      if (conn && conn !== c) { try { conn.close(); } catch (e) {} }
      conn = c;
      st.guestToken = d.token;
      const nm = cleanName(d.name);
      if (nm) st.names.guest = nm;
      setNet('ok');
      let sent = false;
      if (st.stage === 'waiting') { hostNewGame(); sent = true; }
      if (d.pending && d.pending.t === 'move') sent = hostMove('guest', d.pending.moves, d.pending.turnId) || sent;
      if (!sent) bump(false);
      return;
    }
    if (c !== conn) return;
    if (d.t === 'roll') { if (!hostRoll('guest', d.turnId)) send({ t: 'state', s: st }); }
    else if (d.t === 'move') { if (!hostMove('guest', d.moves, d.turnId)) send({ t: 'state', s: st }); }
    else if (d.t === 'again') { if (st.stage === 'over') hostNewGame(); }
    else if (d.t === 'bye') { conn = null; st.guestToken = null; saveOnline(); setNet('left', `${st.names.guest || 'Your friend'} left the game. Anyone with the link can take their seat.`); try { c.close(); } catch (e) {} }
  } else {
    if (d.t === 'state') {
      const s = cleanState(d.s);
      if (!s || s.code !== online.code) { console.warn('Ignored a damaged message from the host.'); return; }
      if (online.state && s.seq < online.state.seq && s.game === online.state.game) return;
      if (online.pending && (s.turnId !== online.pending.turnId || s.stage !== 'move' || s.turn !== 'guest')) online.pending = null;
      online.state = s;
      saveOnline();
      if (net !== 'ok') setNet('ok');
      queueApply(s, true);
    } else if (d.t === 'full') {
      setNet('full', 'This game already has two players. If that\'s you on another device, ask the host to tap "Let a new device join".');
    } else if (d.t === 'bye') {
      setNet('left', `${(online.state && online.state.names.host) || 'The host'} ended the game.`);
    }
  }
}

/* --- Connections --- */
// The matchmaking server is only needed to meet. If it drops, keep the player we're connected to
// and quietly sign back in, rather than starting over and cutting them off.
function signIn(ms) {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (!online) return;
    if (!peer || peer.destroyed || !peer.everOpen) { dropPeer(); if (online.role === 'host') hostConnect(); else guestConnect(); return; }
    if (peer.open) return;
    signIn(15000);                                  // look again, in case this try hangs without an answer
    try { if (!peer.disconnected) peer.disconnect(); peer.reconnect(); } catch (e) {}
  }, ms);
}
const connected = () => !!(conn && conn.open);
function watchPeer(p) { p.on('open', () => { p.everOpen = true; }); p.on('disconnected', () => { if (p === peer && !retryTimer) signIn(1500); }); }
// Let go of the old peer before closing it, so its closing isn't mistaken for a lost connection.
function dropPeer() { const p = peer; peer = null; if (p && !p.destroyed) p.destroy(); }
async function hostConnect() {
  if (!online || online.role !== 'host') return;
  try { await loadPeerJs(); } catch (e) { setNet('bad', e.message); return; }
  dropPeer();
  setNet('wait', online.state.guestToken ? 'Reconnecting…' : 'Opening your room…');
  const p = peer = new Peer(PEER_PREFIX + online.code, { debug: 0 });
  watchPeer(p);
  p.on('open', () => {
    if (p !== peer) return;
    if (conn && conn.open) setNet('ok');
    else if (online.state.guestToken) setNet('wait', `Waiting for ${online.state.names.guest || 'your friend'} to come back. Your game is saved.`);
    else setNet('wait', 'Waiting for your friend to join. Send them the link below.');
  });
  p.on('connection', c => {
    c.on('data', d => onData(c, d));
    c.on('close', () => {
      if (conn === c) { conn = null; setNet('wait', `${online.state.names.guest || 'Your friend'}'s connection dropped. Your game is saved; it continues when they're back.`); }
    });
    c.on('error', () => {});
  });
  p.on('error', e => {
    if (p !== peer) return;
    if (e.type === 'unavailable-id') { if (!connected()) setNet('wait', 'Getting your room back (this can take up to a minute after a reload)…'); signIn(5000); }
    else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { if (!connected()) setNet('wait', 'Can\'t reach the matchmaking service. Retrying…'); signIn(5000); }
    else if (e.type === 'browser-incompatible') setNet('bad', 'This browser can\'t do online play. Try Chrome, Edge, Safari or Firefox.');
  });
}
async function guestConnect() {
  if (!online || online.role !== 'guest') return;
  try { await loadPeerJs(); } catch (e) { setNet('bad', e.message); return; }
  if (peer && !peer.destroyed && peer.open) { dialHost(); return; }
  if (peer && !peer.destroyed) return;   // still opening
  setNet('wait', online.state ? 'Reconnecting…' : 'Connecting to the host…');
  const p = peer = new Peer({ debug: 0 });
  watchPeer(p);
  p.on('open', () => { if (p === peer) dialHost(); });
  p.on('error', e => {
    if (p !== peer) return;
    if (e.type === 'peer-unavailable') {
      setNet('wait', online.state ? `Waiting for ${online.state.names.host || 'the host'} to come back. Your game is saved.` : 'The host isn\'t online. Check the code, or ask them to open the game. Retrying…');
      clearTimeout(dialTimer); dialTimer = setTimeout(dialHost, 4000);
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      if (!connected()) setNet('wait', 'Can\'t reach the matchmaking service. Retrying…');
      signIn(5000);
    } else if (e.type === 'browser-incompatible') setNet('bad', 'This browser can\'t do online play. Try Chrome, Edge, Safari or Firefox.');
  });
}
function dialHost() {
  clearTimeout(dialTimer);
  if (!online || online.role !== 'guest' || !peer || peer.destroyed) return;
  if (conn && conn.open) return;
  if (!peer.open) { guestConnect(); return; }
  const c = peer.connect(PEER_PREFIX + online.code, { reliable: true, serialization: 'json' });
  c.on('open', () => {
    conn = c; lastHeard = Date.now();
    c.send({ t: 'hello', token: online.token, name: online.name, pending: online.pending });
  });
  c.on('data', d => onData(c, d));
  c.on('close', () => {
    if (conn === c) {
      conn = null;
      if (net !== 'full' && net !== 'left') {
        setNet('wait', `Lost the connection to ${(online.state && online.state.names.host) || 'the host'}. Your game is saved. Reconnecting…`);
        clearTimeout(dialTimer); dialTimer = setTimeout(dialHost, 2500);
      }
    }
  });
  c.on('error', () => {});
  setTimeout(() => { if (!c.open && conn !== c) { try { c.close(); } catch (e) {} if (!conn && net !== 'full' && net !== 'left') { clearTimeout(dialTimer); dialTimer = setTimeout(dialHost, 1000); } } }, 12000);
}
// Heartbeat: WebRTC can take a long time to notice a dead link, so both sides ping.
setInterval(() => {
  if (!online || !conn) return;
  if (conn.open) send({ t: 'ping' });
  if (Date.now() - lastHeard > 14000) {
    const c = conn; conn = null;
    try { c.close(); } catch (e) {}
    if (online.role === 'guest') { setNet('wait', 'Reconnecting…'); dialHost(); }
    else setNet('wait', `${online.state.names.guest || 'Your friend'}'s connection dropped. Your game is saved; it continues when they're back.`);
  }
}, 4000);
// Coming back to the tab (or unlocking the phone): reconnect straight away.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !online) return;
  if (online.role === 'host') {
    if (!peer || peer.destroyed) hostConnect();
    else if (peer.disconnected) signIn(0);
  } else {
    if (!peer || peer.destroyed) guestConnect();
    else {
      if (peer.disconnected) signIn(0);
      if (!conn) dialHost();
    }
  }
});

/* --- Your actions in an online game --- */
function onlineRoll() {
  if (online.role === 'host') { phase = 'rolling'; render(); hostRoll('host'); return; }
  if (!send({ t: 'roll', turnId: online.state.turnId })) { setStatus('Not connected to the host yet. Your roll will be possible as soon as you reconnect.'); render(); return; }
  phase = 'rolling';
  setStatus('Rolling…');
  render();
}
function onlineDone() {
  const moves = movesMade.map(([s, t, d, hit]) => [s, t, d, hit]);
  const tid = localTurnId;
  phase = 'wait';
  selected = null; targets = new Map();
  setStatus('Sending your move…');
  render();
  if (online.role === 'host') {
    if (!hostMove('host', moves, tid)) queueApply(online.state, false);
    return;
  }
  online.pending = { t: 'move', moves, turnId: tid };
  saveOnline();
  if (!send(online.pending)) { setStatus('Your move is saved and will be sent as soon as you reconnect.'); render(); }
}
function playAgain() {
  if (!online || !online.state || online.state.stage !== 'over') return;
  if (online.role === 'host') hostNewGame();
  else if (!send({ t: 'again' })) { setStatus('Not connected right now. Try again in a moment.'); render(); }
}

/* --- Showing the shared state --- */
function queueApply(st, animate) {
  applyChain = applyChain.then(() => applyState(st, animate)).catch(e => console.error(e));
}
async function applyState(st, animate) {
  if (!online) return;
  const me = online.role, opp = otherRole(me);
  oppName = st.names[opp] || (me === 'host' ? 'your friend' : 'the host');
  const myPos = toMine(st.pos);
  const keepLocal = st.stage === 'move' && st.turn === me && phase === 'move' && localTurnId === st.turnId;
  if (!keepLocal) {
    // Show the opponent's move one checker at a time, if it follows on from what's on screen.
    if (animate && st.last && st.last.by === opp && st.last.seq > shownSeq && st.last.moves.length) {
      let fp = BG.flip(pos), ok = true;
      const steps = [];
      for (const m of st.last.moves) {
        if (BG.target(fp, m[0], m[2]) !== m[1]) { ok = false; break; }
        fp = BG.applyMove(fp, m[0], m[1]).q;
        steps.push(fp);
      }
      if (ok && BG.key(BG.flip(fp)) === BG.key(myPos)) {
        phase = 'wait'; dice = [];
        aiDice = st.last.dice.slice(); aiDiceLeft = BG.diceFor(aiDice[0], aiDice[1]); lastAi = [];
        for (let k = 0; k < steps.length; k++) {
          pos = BG.flip(steps[k]);
          aiDiceLeft = removeOne(aiDiceLeft, st.last.moves[k][2]);
          lastAi.push(toBoard(st.last.moves[k]));
          render();
          await sleep(450);
        }
      }
    }
    pos = myPos;
    lastAi = st.last && st.last.by === opp ? st.last.moves.map(toBoard) : [];
  }
  shownSeq = st.seq;
  if (st.stage === 'waiting') {
    phase = 'idle'; dice = []; aiDice = [];
    setStatus(me === 'host' ? 'Waiting for your friend to join…' : 'Connecting…');
  } else if (st.stage === 'over') {
    phase = 'over'; dice = []; aiDice = []; selected = null; targets = new Map();
    const kind = { 1: 'a single game', 2: 'a gammon (2 points)', 3: 'a backgammon (3 points)' }[st.result.mult];
    if (st.result.winner === me) setStatus(`You win ${kind}!`, 'win');
    else setStatus(`${oppName} wins ${kind}.`, 'lose');
  } else if (st.turn === me && st.stage === 'move' && online.pending && online.pending.turnId === st.turnId) {
    // We've made this move but the host hasn't confirmed it yet: keep showing it.
    let q = myPos;
    for (const m of online.pending.moves) { if (BG.target(q, m[0], m[2]) !== m[1]) break; q = BG.applyMove(q, m[0], m[1]).q; }
    pos = q; phase = 'wait'; dice = st.dice.slice(); diceLeft = []; aiDice = [];
    setStatus(conn && conn.open ? 'Sending your move…' : 'Your move is saved and will be sent as soon as you reconnect.');
  } else if (st.turn === me) {
    aiDice = [];
    if (st.stage === 'roll') {
      phase = 'roll'; dice = []; diceLeft = [];
      const hit = st.last && st.last.by === opp && st.last.moves.some(m => m[3]);
      setStatus(hit ? `${oppName} hit you! Roll to bring your checker back in.` : 'Your turn: roll the dice', hit ? 'lose' : 'mine');
    } else if (!keepLocal) {
      if (phase === 'rolling') await rollAnim(v => { dice = v; }, st.dice);
      localTurnId = st.turnId;
      startMove(st.dice[0], st.dice[1]);
      if (st.opening && st.turnId && !st.last) setStatus(`You go first with ${st.dice[0]}-${st.dice[1]}. Click a checker to move it.`);
    }
  } else {
    phase = 'wait'; dice = []; selected = null; targets = new Map();
    if (st.stage === 'roll') { aiDice = []; setStatus(`${oppName}'s turn: waiting for them to roll…`); }
    else {
      if (aiDice.length !== 2 || aiDice[0] !== st.dice[0] || aiDice[1] !== st.dice[1]) await rollAnim(v => { aiDice = v; }, st.dice);
      aiDiceLeft = BG.diceFor(st.dice[0], st.dice[1]);
      setStatus(`${oppName} rolled ${st.dice[0]}-${st.dice[1]} and is moving…`);
    }
  }
  renderOnlineLog(st);
  renderOnline();
  render();
}
function renderOnlineLog(st) {
  const ul = $('log');
  ul.innerHTML = '';
  const me = online.role;
  const who = r => r === me ? 'You' : (st.names[r] || (r === 'host' ? 'Host' : 'Guest'));
  for (const e of st.log.slice().reverse()) {
    const li = document.createElement('li');
    let text = '';
    if (e.k === 'game') { li.className = 'game'; text = `Game ${e.g}`; }
    else if (e.k === 'open') text = `${who('host')} rolled ${e.a}, ${who('guest')} rolled ${e.b}. ${who(e.first)} ${e.first === me ? 'go' : 'goes'} first.`;
    else if (e.k === 'move') text = `${who(e.by)}: ${e.dice[0]}-${e.dice[1]} · ${BG.describe(e.by === me ? e.moves : e.moves.map(toBoard))}${e.moves.some(m => m[3]) ? ' (hit!)' : ''}`;
    else if (e.k === 'pass') text = `${who(e.by)} rolled ${e.dice[0]}-${e.dice[1]} and couldn't move.`;
    else if (e.k === 'end') { li.className = 'game'; text = `${who(e.winner)} won ${({ 1: 'a single game', 2: 'a gammon', 3: 'a backgammon' })[e.mult]} (+${e.mult})`; }
    li.textContent = text;
    ul.appendChild(li);
  }
}
function renderOnline() {
  const el = $('online');
  $('matchCol').hidden = !online;
  if (!online) {
    const code = (location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1] || '';
    el.innerHTML = `
      <p>Play someone on another phone, tablet or computer. One of you taps <b>Host a game</b> and sends the other the link. There's no computer player and no coach here: it's just the two of you.</p>
      <div class="row"><input type="text" id="nameIn" maxlength="20" placeholder="Your name" value="${esc(savedName())}" aria-label="Your name"></div>
      ${code ? '' : '<div class="row"><button id="hostBtn" class="primary">Host a game</button></div>'}
      <div class="row"><input type="text" id="codeIn" class="code" maxlength="5" placeholder="CODE" value="${esc(code.toUpperCase())}" aria-label="Room code"><button id="joinBtn"${code ? ' class="primary"' : ''}>Join game</button></div>
      <div class="small">${code ? 'You were invited: enter your name and tap Join game.' : 'Got a code from a friend? Type it in and tap Join game.'}</div>`;
    if ($('hostBtn')) $('hostBtn').onclick = hostGame;
    $('joinBtn').onclick = () => joinGame($('codeIn').value);
    $('codeIn').onkeydown = e => { if (e.key === 'Enter') joinGame($('codeIn').value); };
    return;
  }
  const st = online.state;
  const cls = { ok: 'ok', wait: 'wait', bad: 'bad', full: 'bad', left: 'bad' }[net] || 'wait';
  const msg = net === 'ok' ? `Connected to ${esc(oppName)}.` : esc(netMsg || 'Connecting…');
  const link = inviteLink(online.code);
  el.innerHTML = `
    <div class="row"><span class="small">Room</span><span class="room">${esc(online.code)}</span><span class="small">You are ${esc(online.name)}${online.role === 'host' ? ' (host)' : ''}</span></div>
    <div class="net ${cls}">${msg}</div>
    ${online.role === 'host' ? `<div class="link" id="linkTxt">${esc(link)}</div>
    <div class="row"><button id="copyBtn">Copy invite link</button>${navigator.share ? '<button id="shareBtn">Share…</button>' : ''}</div>` : ''}
    <div class="row"><button id="leaveBtn">Leave game</button></div>
    ${online.role === 'host' && st && st.guestToken && net !== 'ok' ? '<a href="#" class="small" id="resetSeat">Let a new device join (if your friend switched phones)</a>' : ''}`;
  if ($('copyBtn')) $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText(link); $('copyBtn').textContent = 'Copied!'; }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('linkTxt')); getSelection().removeAllRanges(); getSelection().addRange(r); $('copyBtn').textContent = 'Press Ctrl+C to copy'; }
  };
  if ($('shareBtn')) $('shareBtn').onclick = () => navigator.share({ title: 'Backgammon', text: `Play backgammon with me! Room ${online.code}`, url: link }).catch(() => {});
  $('leaveBtn').onclick = leaveOnline;
  if ($('resetSeat')) $('resetSeat').onclick = e => {
    e.preventDefault();
    if (!confirm('Let a different device take your friend\'s seat? Their current device won\'t be able to rejoin.')) return;
    online.state.guestToken = null; saveOnline();
    setNet('wait', 'The seat is open: the next person to open the link takes it.');
  };
  const sc = st ? st.score : { host: 0, guest: 0 };
  const me = online.role, opp = otherRole(me);
  $('matchScore').innerHTML = `<span class="pill">You<b>${sc[me]}</b></span><span class="pill">${esc(oppName)}<b>${sc[opp]}</b></span><span class="pill">Games<b>${st ? st.game : 0}</b></span>`;
}

function hostGame() {
  const name = cleanName($('nameIn').value) || 'Player 1';
  rememberName(name);
  const code = newCode();
  online = { role: 'host', code, name, state: blankState(code, name), pending: null };
  shownSeq = -1; localTurnId = -1;
  saveOnline();
  window.history.replaceState(null, '', '#join=' + code);
  pos = BG.startPos(); lastAi = [];
  queueApply(online.state, false);
  hostConnect();
}
function joinGame(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) { alert('Room codes are 5 letters and numbers, like K7QXM.'); return; }
  const name = cleanName($('nameIn') && $('nameIn').value) || 'Player 2';
  rememberName(name);
  online = { role: 'guest', code, name, token: newToken(), state: null, pending: null };
  shownSeq = -1; localTurnId = -1;
  saveOnline();
  window.history.replaceState(null, '', '#join=' + code);
  pos = BG.startPos(); lastAi = []; phase = 'idle';
  setStatus('Connecting to the host…');
  render();
  guestConnect();
}
function leaveOnline(ask = true) {
  if (online && ask && !confirm('Leave this online game? You won\'t be able to come back to it.')) return;
  send({ t: 'bye' });
  const old = peer; peer = null;
  if (old) setTimeout(() => { if (!old.destroyed) old.destroy(); }, 300);   // leave time for the goodbye to go out
  clearTimeout(retryTimer); clearTimeout(dialTimer); retryTimer = null;
  conn = null; online = null; net = 'idle';
  saveOnline();
  window.history.replaceState(null, '', location.pathname);
  pos = BG.startPos(); phase = 'idle'; dice = []; aiDice = []; lastAi = []; selected = null; targets = new Map();
  $('log').innerHTML = '';
  setStatus('Host a game or join one to play online.');
  renderOnline();
  render();
}
function resumeOnline() {
  if (!online) return;
  shownSeq = -1; localTurnId = -1; phase = 'idle';
  setStatus('Reconnecting…');
  if (online.state) queueApply(online.state, false);
  if (online.role === 'host') hostConnect(); else guestConnect();
}

/* ---------- Input ---------- */
$('board').addEventListener('click', e => {
  const el = e.target.closest('[data-pt]');
  if (!el || phase !== 'move') return;
  const pt = +el.dataset.pt;
  if (selected !== null && targets.has(pt)) { doMoves(targets.get(pt)); return; }
  if (pt !== 0 && pos[pt] > 0) {
    if (selected === pt) { selected = null; targets = new Map(); render(); return; }
    const t = targetsFrom(pt);
    if (t.size) { selected = pt; targets = t; }
    else {
      selected = null; targets = new Map();
      if (pos[25] && pt !== 25) setStatus('You have a checker on the bar: bring it in first.', 'lose');
      else setStatus(`That checker can't move with ${diceLeft.join(' and ')}.`);
    }
    render();
    return;
  }
  selected = null; targets = new Map();
  render();
});
$('rollBtn').onclick = rollHuman;
$('undoBtn').onclick = undo;
$('doneBtn').onclick = endHumanTurn;
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === ' ' && phase === 'roll') { e.preventDefault(); rollHuman(); }
  else if (k === 'enter' && phase === 'move') { e.preventDefault(); endHumanTurn(); }
  else if ((k === 'u' || k === 'backspace') && phase === 'move') { e.preventDefault(); undo(); }
  else if (k === 'escape') { selected = null; targets = new Map(); render(); }
});
// An invite link opened in a tab that already has the game open.
window.addEventListener('hashchange', () => {
  const code = ((location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1] || '').toUpperCase();
  if (!code || (online && online.code === code)) return;
  if (online) { alert(`You're already in online game ${online.code}. Leave it first to join ${code}.`); window.history.replaceState(null, '', '#join=' + online.code); return; }
  setStatus('Enter your name and tap Join game.'); renderOnline(); render();
});
$('againBtn').onclick = playAgain;

// Start up: resume a saved online game, or open the join form for an invite link.
try { online = JSON.parse(localStorage.getItem(ONLINE_KEY) || 'null'); } catch (e) { online = null; }
if (online && !goodSave(online)) { online = null; saveOnline(); }
if (online && online.role === 'guest' && online.state) online.state = cleanState(online.state);
const joinCode = ((location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1] || '').toUpperCase();
if (online && joinCode && joinCode !== online.code) {
  if (confirm(`You were invited to room ${joinCode}. Leave your current online game (room ${online.code}) and join the new one?`)) { online = null; saveOnline(); }
  else window.history.replaceState(null, '', '#join=' + online.code);
}
if (online) resumeOnline();
else setStatus(joinCode ? 'Enter your name and tap Join game.' : 'Host a game or join one to play online.');
renderOnline();
render();

/* ============================================================
   Bonita: Clean Sweep
   Чистый HTML/CSS/JS: логика, ИИ «Бригада уборщиков», Web Audio, статистика
   ============================================================ */

'use strict';

/* -------------------------- DOM -------------------------- */

const introScreen = document.getElementById('intro-screen');
const introStage = document.getElementById('introStage');
const startBtn = document.getElementById('startBtn');
const gameScreen = document.getElementById('game-screen');
const speechEl = document.getElementById('speech');
const resetBtn = document.getElementById('resetBtn');
const waitBtn = document.getElementById('waitBtn');
const board = document.getElementById('board');
const arena = document.querySelector('.arena');
const piecesLayer = document.getElementById('piecesLayer');
const rankNameEl = document.getElementById('rankName');
const scoreLineEl = document.getElementById('scoreLine');
const nextRankHintEl = document.getElementById('nextRankHint');
const progressFill = document.getElementById('progressFill');
const ranksHelpBtn = document.getElementById('ranksHelpBtn');
const ranksHelpPanel = document.getElementById('ranksHelp');
const resetStatsBtn = document.getElementById('resetStatsBtn');
const rankToast = document.getElementById('rankToast');
const endCutscene = document.getElementById('end-cutscene');
const finaleCaption = document.getElementById('finaleCaption');
const finaleCaptionText = document.getElementById('finaleCaptionText');
const finaleCheer = document.getElementById('finaleCheer');
const finaleResetBtn = document.getElementById('finaleResetBtn');

/* -------------------------- Константы -------------------------- */

const SIZE = 8;
const B_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

const RANKS = [
  { name: 'Новичок на коврике',          wins: 0,   ratio: 0,    strict: false },
  { name: 'Юный уклонист',               wins: 5,   ratio: 0.05, strict: true  },
  { name: 'Мастер диванных маневров',    wins: 15,  ratio: 0.30, strict: true  },
  { name: 'Гроза пылесосов',             wins: 35,  ratio: 0.55, strict: true  },
  { name: 'Неуловимый призрак паркета',  wins: 65,  ratio: 0.75, strict: true  },
  { name: 'Легенда чистых полов',        wins: 100, ratio: 0.95, strict: false }
];

const RANK_DESCRIPTIONS = [
  'старт (до 5 побед)',
  'от 5 побед и винрейт > 5%',
  'от 15 побед и винрейт > 30%',
  'от 35 побед и винрейт > 55%',
  'от 65 побед и винрейт > 75%',
  'от 100 побед и винрейт ≥ 95%'
];

const LINES = {
  start: [
    'Боня, держись! Беги ко мне!',
    'Не бойся этих жужжалок!'
  ],
  danger: [
    'Осторожно, зажимают!',
    'Маневрируй, Боня, не дай себя окружить!'
  ],
  nearTop: [
    'Ура, почти в домике! Еще чуть-чуть!',
    'Давай, Боня, я уже достала вкусняшку!'
  ],
  move: [
    'Верно, так! Продолжай в том же духе!',
    'Хороший маневр, Боня!',
    'Еще чуть-чуть — и ты у меня!'
  ],
  wait: [
    'Тихо, Боня, сидим смирно, пусть проедут мимо!',
    'Выжидаем удобный момент...'
  ],
  win: ['Уборка без жертв! И дома чисто, и собака цела!'],
  lose: ['Эх, загнали на диван! Жми «Перепылесосить»!'],
  rankUp: ['Боня, ты теперь настоящая звезда уборки!'],
  rankDown: ['Ничего страшного, Боня, сейчас отыграемся!']
};

/* -------------------------- Состояние -------------------------- */

let state = null;
let cleaned = new Set();
let cellEls = [];
let pieceEls = { bonya: null, vacuums: [] };
let inputLocked = true;
let aiTimer = null;
let captureTimer = null;   // задержка перед экраном поражения после наезда
let toastTimer = null;
let finaleTimer = null;    // таймер автозавершения кат-сцены
let finaleDone = null;     // что показать после проезда
const speechIndex = {};

let totalGames = readStat('totalGames');
let wins = readStat('wins');

/* ============================================================
   Web Audio API — звуки без аудиофайлов
   ============================================================ */

let audioCtx = null;
let noiseBuffer = null;

function ensureAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;

  if (!audioCtx) {
    audioCtx = new AudioCtor();
    // Тихий импульс для разблокировки контекста жестом пользователя.
    const unlock = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    g.gain.value = 0.0001;
    unlock.connect(g).connect(audioCtx.destination);
    unlock.start();
    unlock.stop(audioCtx.currentTime + 0.02);
  }

  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoise(ctx) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    const length = Math.floor(ctx.sampleRate * 0.4);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Короткий аркадный двойной «гав!»: резкий импульс с падением частоты. */
function playBark() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;

  [0, 0.17].forEach((offset, index) => {
    const t = now + offset;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = index === 0 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(index === 0 ? 520 : 470, t);
    osc.frequency.exponentialRampToValueAtTime(index === 0 ? 150 : 135, t + 0.11);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1900, t);
    filter.frequency.exponentialRampToValueAtTime(600, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.19, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);

    const noise = ctx.createBufferSource();
    noise.buffer = getNoise(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1200;
    band.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    noise.connect(band).connect(noiseGain).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.1);
  });
}

/** Тихий жужжаще-щелкающий звук хода пылесоса. */
function playVacuum() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(105, t);
  osc.frequency.linearRampToValueAtTime(88, t + 0.16);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.045, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.2);

  const click = ctx.createBufferSource();
  click.buffer = getNoise(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 900;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.035, t);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  click.connect(hp).connect(clickGain).connect(ctx.destination);
  click.start(t);
  click.stop(t + 0.06);
}

/** Мягкий шаг Бони. */
function playStep() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(620, t);
  osc.frequency.exponentialRampToValueAtTime(880, t + 0.08);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.055, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.12);
}

function tone(ctx, freq, start, duration, type, volume) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playWin() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    tone(ctx, freq, t + i * 0.13, 0.2, 'triangle', 0.11);
  });
  tone(ctx, 1046.5, t + 0.54, 0.4, 'sine', 0.08);
}

function playLose() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  [392, 330, 262, 196].forEach((freq, i) => {
    tone(ctx, freq, t + i * 0.16, 0.24, 'sawtooth', 0.05);
  });
}

/** Торжественная фанфара из пяти восходящих нот для сцены победы. */
function playFinaleWin() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
    const at = t + i * 0.14;
    tone(ctx, freq, at, 0.24, 'triangle', 0.12);
    tone(ctx, freq / 2, at, 0.24, 'sine', 0.05);
  });
  tone(ctx, 1046.5, t + 0.78, 0.6, 'triangle', 0.09);
  tone(ctx, 1318.51, t + 0.78, 0.6, 'sine', 0.06);
}

/** Разочарованный нисходящий slide «ууу-у-у...». */
function playSadSlide() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.exponentialRampToValueAtTime(310, t + 0.45);
  osc.frequency.setValueAtTime(310, t + 0.5);
  osc.frequency.exponentialRampToValueAtTime(110, t + 1.3);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1400, t);
  filter.frequency.exponentialRampToValueAtTime(420, t + 1.3);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.075, t + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 1.38);
}

/* ============================================================
   Реплики хозяйки
   ============================================================ */

function say(kind) {
  const lines = LINES[kind] || LINES.move;
  const i = speechIndex[kind] || 0;
  speechEl.textContent = lines[i % lines.length];
  speechIndex[kind] = i + 1;
}

function vacuumIsNear() {
  if (!state) return false;
  return state.vacuums.some((v) =>
    Math.abs(v.row - state.bonya.row) === 1 &&
    Math.abs(v.col - state.bonya.col) === 1
  );
}

function updateContextSpeech() {
  if (!state || state.over) return;
  if (vacuumIsNear()) {
    say('danger');
  } else if (state.bonya.row <= 3) {
    say('nearTop');
  } else {
    say('move');
  }
}

// «Ждать» доступно только в спокойный ход Бони, а не во время анимаций/ИИ.
function updateWaitButton() {
  const active = !gameScreen.classList.contains('hidden') &&
    !gameScreen.classList.contains('appearing') &&
    !inputLocked &&
    !!state && !state.over && state.turn === 'bonya';
  waitBtn.disabled = !active;
}

/* ============================================================
   Статистика и звания (localStorage)
   ============================================================ */

function readStat(key) {
  try {
    const value = parseInt(localStorage.getItem(key), 10);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch (err) {
    return 0;
  }
}

function saveStats() {
  try {
    localStorage.setItem('totalGames', String(totalGames));
    localStorage.setItem('wins', String(wins));
  } catch (err) {
    // Приватный режим — игра продолжает работать без сохранения.
  }
}

function getRank(w, g) {
  const ratio = g > 0 ? w / g : 0;
  for (let i = RANKS.length - 1; i >= 0; i--) {
    const rank = RANKS[i];
    if (rank.wins === 0) return i;
    const ratioOk = rank.strict ? ratio > rank.ratio : ratio >= rank.ratio;
    if (w >= rank.wins && ratioOk) return i;
  }
  return 0;
}

// Индекс звания — единственная точка сравнения рангов до и после партии.
function getRankIndex(w, g) {
  return getRank(w, g);
}

function winsWord(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'победа';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'победы';
  return 'побед';
}

function nextRankText(index, w, g) {
  if (index >= RANKS.length - 1) {
    return 'Высшее звание достигнуто — так держать!';
  }

  const target = RANKS[index + 1];
  let need = Math.max(0, target.wins - w);
  const maxSteps = 100000;

  while (need <= maxSteps) {
    const newWins = w + need;
    const newGames = g + need;
    const newRatio = newGames > 0 ? newWins / newGames : 0;
    const ratioOk = target.strict ? newRatio > target.ratio : newRatio >= target.ratio;
    if (newWins >= target.wins && ratioOk) break;
    need++;
  }

  const ratio = g > 0 ? w / g : 0;
  const rate = Math.round(ratio * 100);
  const targetRate = Math.round(target.ratio * 100);
  const ratioOk = target.strict ? ratio > target.ratio : ratio >= target.ratio;
  const note = ratioOk
    ? `винрейт уже ${rate}% ✓`
    : `винрейт ${rate}% — нужно ${target.strict ? 'больше' : 'не ниже'} ${targetRate}%`;

  return `До ранга «${target.name}»: еще ${need} ${winsWord(need)} (${note})`;
}

function rankProgress(index, w, g) {
  if (index >= RANKS.length - 1) return 100;

  const current = RANKS[index];
  const target = RANKS[index + 1];
  const ratio = g > 0 ? w / g : 0;

  const winPart = target.wins > 0 ? Math.min(1, w / target.wins) : 1;
  const span = target.ratio - current.ratio;
  let ratioPart = 1;

  if (span > 0) {
    ratioPart = Math.min(1, Math.max(0, (ratio - current.ratio) / span));
  } else if (target.strict ? ratio <= target.ratio : ratio < target.ratio) {
    ratioPart = 0;
  }

  return Math.round(Math.min(winPart, ratioPart) * 100);
}

function renderRanksHelp(currentIndex) {
  ranksHelpPanel.innerHTML = RANKS.map((rank, i) => {
    const unlocked = i <= currentIndex;
    const mark = unlocked ? '✓' : '🔒';
    const classes = 'rank-item' + (i === currentIndex ? ' current' : '') +
      (unlocked ? ' unlocked' : ' locked');
    return `<div class="${classes}"><span class="mark">${mark}</span>` +
      `<span>${i}. ${rank.name} — ${RANK_DESCRIPTIONS[i]}</span></div>`;
  }).join('');
}

function updateStatusCard() {
  const ratio = totalGames > 0 ? wins / totalGames : 0;
  const winRate = Math.round(ratio * 100);
  const rankIndex = getRankIndex(wins, totalGames);

  rankNameEl.textContent = RANKS[rankIndex].name;
  scoreLineEl.textContent = `Побед: ${wins} из ${totalGames} (${winRate}%)`;
  nextRankHintEl.textContent = nextRankText(rankIndex, wins, totalGames);
  progressFill.style.width = rankProgress(rankIndex, wins, totalGames) + '%';
  renderRanksHelp(rankIndex);
  return rankIndex;
}

function showRankToast(direction, rankName) {
  rankToast.textContent = direction === 'up'
    ? `🎉 Поздравляем! Повышение ранга! Ты теперь — ${rankName}! 🏆`
    : `📉 Понижение ранга! Процент побед упал — текущее звание: ${rankName}`;

  rankToast.classList.toggle('downgrade', direction === 'down');
  rankToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => rankToast.classList.remove('show'), 4000);
}

/* ============================================================
   Игровая логика и доска
   ============================================================ */

function keyOf(r, c) {
  return r + ',' + c;
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function isDark(r, c) {
  return (r + c) % 2 === 0;
}

function seeded(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function makeDust(r, c) {
  const count = 4 + Math.floor(seeded(r * 17 + c * 5) * 3);
  let html = '';
  for (let i = 0; i < count; i++) {
    const a = seeded(r * 101 + c * 13 + i * 7);
    const b = seeded(r * 57 + c * 31 + i * 11);
    const size = 3 + Math.floor(seeded(r * 23 + c * 9 + i * 5) * 4);
    const tone = seeded(r * 7 + c * 3 + i * 17) > 0.68 ? 'var(--dust-dark)' : 'var(--dust-light)';
    const opacity = (0.45 + seeded(r * 29 + c * 19 + i * 3) * 0.35).toFixed(2);
    html += `<i style="left:${(12 + a * 72).toFixed(1)}%;top:${(12 + b * 72).toFixed(1)}%;` +
      `width:${size}px;height:${size}px;background:${tone};opacity:${opacity}"></i>`;
  }
  return html;
}

function buildBoard() {
  board.innerHTML = '';
  cellEls = [];
  const fragment = document.createDocumentFragment();

  for (let r = 0; r < SIZE; r++) {
    cellEls[r] = [];
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      const dark = isDark(r, c);
      cell.className = 'cell ' + (dark ? 'dark' : 'light') + (r === 0 ? ' finish-row' : '');
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', `Ряд ${r + 1}, столбец ${c + 1}${dark ? ', игровая' : ''}${r === 0 ? ', зона финиша' : ''}`);
      if (dark) {
        const dust = document.createElement('span');
        dust.className = 'dust';
        dust.innerHTML = makeDust(r, c);
        cell.appendChild(dust);
        if (r === 0) {
          const badge = document.createElement('span');
          badge.className = 'finish-badge';
          badge.setAttribute('aria-hidden', 'true');
          badge.textContent = '♥';
          cell.appendChild(badge);
        }
      }
      cellEls[r][c] = cell;
      fragment.appendChild(cell);
    }
  }
  board.appendChild(fragment);
}

function markCleaned(r, c) {
  cleaned.add(keyOf(r, c));
  const dust = cellEls[r] && cellEls[r][c] && cellEls[r][c].querySelector('.dust');
  if (dust) dust.classList.add('cleaned');
}

function buildPieces() {
  piecesLayer.innerHTML = '';
  const bonya = document.createElement('div');
  bonya.className = 'piece bonya';
  bonya.innerHTML = '<img class="piece-img" src="./bonya.png" alt="">';
  piecesLayer.appendChild(bonya);
  pieceEls.bonya = bonya;

  pieceEls.vacuums = [];
  for (let i = 0; i < 4; i++) {
    const vacuum = document.createElement('div');
    vacuum.className = 'piece vacuum';
    vacuum.innerHTML = '<img class="piece-img" src="./vacuum.png" alt="">';
    piecesLayer.appendChild(vacuum);
    pieceEls.vacuums.push(vacuum);
  }
}

function setPiece(element, piece) {
  element.style.setProperty('--col', piece.col);
  element.style.setProperty('--row', piece.row);
  const img = element.querySelector('.piece-img');

  if (element.classList.contains('vacuum')) {
    // vacuum.png изначально смотрит влево: ход вправо — зеркалим, влево — оригинал.
    img.classList.remove('facing-left');
    img.style.transform = piece.flipped ? 'scaleX(-1)' : 'scaleX(1)';
  } else {
    // Боню не трогаем — у неё остаётся прежняя логика через класс.
    img.style.transform = '';
    img.classList.toggle('facing-left', piece.dir === -1);
  }
}

function syncPieces(instant) {
  if (instant) piecesLayer.classList.add('no-transition');
  setPiece(pieceEls.bonya, state.bonya);
  state.vacuums.forEach((v, i) => setPiece(pieceEls.vacuums[i], v));
  if (instant) {
    void piecesLayer.offsetWidth;
    requestAnimationFrame(() => piecesLayer.classList.remove('no-transition'));
  }
}

function clearHighlights() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) cellEls[r][c].classList.remove('available');
  }
}

function highlightBonyaMoves() {
  clearHighlights();
  for (const move of bonyaMoves(state)) {
    cellEls[move.row][move.col].classList.add('available');
  }
}

function startGame() {
  clearTimeout(aiTimer);
  clearTimeout(captureTimer);
  clearTimeout(toastTimer);
  hideFinale();
  rankToast.classList.remove('show');

  state = {
    bonya: { row: 7, col: 3, dir: 1 },
    vacuums: [0, 2, 4, 6].map((col) => ({ row: 0, col, dir: 1, flipped: true })),
    turn: 'bonya',
    over: false
  };

  cleaned = new Set();
  buildBoard();
  buildPieces();

  // Стартовые клетки заняты — пыли на них нет.
  markCleaned(7, 3);
  [0, 2, 4, 6].forEach((col) => markCleaned(0, col));

  syncPieces(true);
  pieceEls.bonya.classList.remove('caught');
  highlightBonyaMoves();

  say('start');
  updateStatusCard();
  updateWaitButton();
}

/* -------------------------- Ходы -------------------------- */

function occupied(s, r, c) {
  if (s.bonya.row === r && s.bonya.col === c) return true;
  return s.vacuums.some((v) => v.row === r && v.col === c);
}

function bonyaMoves(s) {
  const moves = [];
  for (const [dr, dc] of B_DIRS) {
    const r = s.bonya.row + dr;
    const c = s.bonya.col + dc;
    if (inside(r, c) && !occupied(s, r, c)) moves.push({ row: r, col: c });
  }
  return moves;
}

// Пылесос ездит по любой диагонали: вверх и вниз, влево и вправо.
// Боню здесь не трогаем — её поимка проверяется отдельно в начале хода ИИ.
function vacuumMovesFor(s, index) {
  const v = s.vacuums[index];
  const moves = [];
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      const r = v.row + dr;
      const c = v.col + dc;
      if (!inside(r, c) || !isDark(r, c)) continue;
      if (occupied(s, r, c)) continue; // Боня и другие пылесосы — препятствия
      moves.push({ row: r, col: c });
    }
  }
  return moves;
}

function updateDirection(piece, newCol) {
  if (newCol < piece.col) piece.dir = -1;
  else if (newCol > piece.col) piece.dir = 1;
}

// Для пылесоса: dir === 1 (вправо) означает зеркало, dir === -1 — оригинал.
function updateVacuumDirection(vacuum, newCol) {
  updateDirection(vacuum, newCol);
  vacuum.flipped = vacuum.dir === 1;
}

function handlePlayerMove(move) {
  const bonya = state.bonya;
  updateDirection(bonya, move.col);
  bonya.row = move.row;
  bonya.col = move.col;

  playStep();
  syncPieces(false);
  clearHighlights();

  // Боня добежала до хозяйки. Победа идёт через тот же finishGame → startFinale(true),
  // что и поражение: контейнер #end-cutscene снимает hidden и показывает плашку.
  if (bonya.row === 0) {
    finishGame(true);
    return;
  }

  state.turn = 'vacuum';
  updateContextSpeech();
  updateWaitButton();
  aiTimer = setTimeout(makeAiMove, 520);
}

// Ход компьютера: сначала проверяем неосторожную Боню, потом убираем пыль.
function makeAiMove() {
  if (!state || state.over || state.turn !== 'vacuum') return;

  // 1. Боня стоит на диагонали от пылесоса. Наезд — только если рядом ровно один.
  // Если соседей двое и больше, они «теряются» друг перед другом и ход мирный.
  const adjacentVacuums = state.vacuums.filter((v) =>
    Math.abs(v.row - state.bonya.row) === 1 &&
    Math.abs(v.col - state.bonya.col) === 1
  );

  if (adjacentVacuums.length === 1) {
    const v = adjacentVacuums[0];
    updateVacuumDirection(v, state.bonya.col); // разворот в сторону броска
    v.row = state.bonya.row;
    v.col = state.bonya.col;
    markCleaned(v.row, v.col);

    playVacuum();
    syncPieces(false);
    pieceEls.bonya.classList.add('caught');
    playBark();
    captureTimer = setTimeout(() => finishGame(false, 'capture'), 480);
    return;
  }

  // 2. Охота за пылью без притяжения к Боне.
  const move = chooseVacuumMove(state);
  if (!move) {
    // Теоретически возможно только если все клетки вокруг заняты фишками.
    state.turn = 'bonya';
    highlightBonyaMoves();
    updateContextSpeech();
    updateWaitButton();
    return;
  }

  const vacuum = state.vacuums[move.index];
  updateVacuumDirection(vacuum, move.col);
  vacuum.row = move.row;
  vacuum.col = move.col;
  markCleaned(move.row, move.col);

  playVacuum();
  syncPieces(false);

  // Боня зажата — поражение.
  if (bonyaMoves(state).length === 0) {
    finishGame(false);
    return;
  }

  state.turn = 'bonya';
  highlightBonyaMoves();
  updateContextSpeech();
  updateWaitButton();
}

// Полное скрытие сцены — только при старте новой партии.
function hideFinale() {
  clearTimeout(finaleTimer);
  finaleTimer = null;
  finaleDone = null;
  endCutscene.classList.add('hidden');
  endCutscene.classList.remove('win', 'lose', 'run', 'done');
}

function startFinale(isWin, reason, onDone) {
  hideFinale();
  finaleDone = onDone;

  finaleCaptionText.textContent = isWin
    ? 'Боня в домике! Уборка завершена! 🐾'
    : 'Ой, Боню загнали на диван! 🐾';

  finaleCheer.textContent = isWin
    ? 'Комната сияет, и йорк в полном порядке!'
    : 'Не расстраивайся, Боня, в этот раз точно проскочим!';

  finaleResetBtn.textContent = isWin ? 'Может, ещё раз?' : 'Перепылесосить';

  endCutscene.classList.add(isWin ? 'win' : 'lose');
  endCutscene.classList.remove('hidden', 'done');
  void endCutscene.offsetWidth; // перезапуск анимации при новой партии
  endCutscene.classList.add('run');
  endCutscene.focus({ preventScroll: true });

  if (isWin) {
    // Та же кат-сцена и тот же finaleRideAcross, что при поражении; только пара стоит верхом.
    // Вместе с проездом звучит весёлая победная мелодия.
    playFinaleWin();
  } else {
    // При наезде лай уже звучал в момент броска — не дублируем его.
    if (reason !== 'capture') playBark();
    playSadSlide();
  }

  // Победа 4.8s, поражение 4.5s — как и CSS-анимация проезда.
  finaleTimer = setTimeout(endFinale, isWin ? 4800 : 4500);
}

// Проезд закончился: убираем персонажей, но оставляем плашку на доске.
function endFinale() {
  if (!finaleDone) return;
  const done = finaleDone;
  clearTimeout(finaleTimer);
  finaleTimer = null;
  finaleDone = null;
  endCutscene.classList.remove('run');
  endCutscene.classList.add('done');
  done();
}

function finishGame(isWin, reason) {
  if (!state || state.over) return;
  state.over = true;
  clearTimeout(aiTimer);
  clearTimeout(captureTimer);
  clearHighlights();
  updateWaitButton();

  // Ранг сравнивается строго до и строго после обновления статистики.
  const oldRankIndex = getRankIndex(wins, totalGames);
  totalGames += 1;
  if (isWin) wins += 1;
  saveStats();
  const newRankIndex = updateStatusCard();

  const rankChanged = newRankIndex !== oldRankIndex;
  const rankDirection = rankChanged
    ? (newRankIndex > oldRankIndex ? 'up' : 'down')
    : null;

  say(rankChanged
    ? (rankDirection === 'up' ? 'rankUp' : 'rankDown')
    : (isWin ? 'win' : 'lose'));

  // Плашка ранга появится сразу после проезда, не перекрывая сцену.
  startFinale(isWin, reason, () => {
    if (rankChanged) showRankToast(rankDirection, RANKS[newRankIndex].name);
  });
}

/* ============================================================
   ИИ: охота за пылью по всем 4 диагоналям
   ============================================================ */

// Неубранные тёмные клетки в зоне в сторону выбранного хода.
function dustInZone(s, rowA, rowB, colA, colB) {
  const rMin = Math.min(rowA, rowB);
  const rMax = Math.max(rowA, rowB);
  const cMin = Math.min(colA, colB);
  const cMax = Math.max(colA, colB);
  let count = 0;
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      if (inside(r, c) && isDark(r, c) && !cleaned.has(keyOf(r, c))) count++;
    }
  }
  return count;
}

function chooseVacuumMove(s) {
  // Случайно берём пылесос, у которого есть свободная диагональ.
  const candidates = [];
  for (let i = 0; i < s.vacuums.length; i++) {
    const moves = vacuumMovesFor(s, i);
    if (moves.length > 0) candidates.push({ index: i, moves });
  }
  if (candidates.length === 0) return null;

  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  const moves = picked.moves;
  if (moves.length === 1) {
    return { index: picked.index, row: moves[0].row, col: moves[0].col };
  }

  const v = s.vacuums[picked.index];
  const scored = moves.map((move) => {
    const dr = move.row - v.row;
    const dc = move.col - v.col;
    const rowA = dr === 1 ? v.row + 1 : 0;
    const rowB = dr === 1 ? SIZE - 1 : v.row - 1;
    const colA = dc === 1 ? v.col + 1 : 0;
    const colB = dc === 1 ? SIZE - 1 : v.col - 1;

    // Пыль прямо на соседней клетке важнее общей статистики зоны.
    const adjacentDust = !cleaned.has(keyOf(move.row, move.col)) ? 1000 : 0;
    return {
      move,
      score: dustInZone(s, rowA, rowB, colA, colB) + adjacentDust
    };
  });

  const bestScore = Math.max(...scored.map((item) => item.score));
  const bestMoves = scored.filter((item) => item.score === bestScore).map((item) => item.move);

  // 80% — едем туда, где больше пыли; 20% — случайный поворот.
  const finalMove = Math.random() < 0.8
    ? bestMoves[Math.floor(Math.random() * bestMoves.length)]
    : moves[Math.floor(Math.random() * moves.length)];

  return { index: picked.index, row: finalMove.row, col: finalMove.col };
}

/* ============================================================
   Ввод, интро, регистрация Service Worker
   ============================================================ */

board.addEventListener('click', (event) => {
  const cell = event.target.closest('.cell');
  if (!cell || inputLocked || !state || state.over || state.turn !== 'bonya') return;

  const r = Number(cell.dataset.row);
  const c = Number(cell.dataset.col);
  const move = bonyaMoves(state).find((m) => m.row === r && m.col === c);
  if (move) {
    event.stopPropagation(); // иначе победный клик всплывает на .arena и обрывает кат-сцену
    handlePlayerMove(move);
  }
});

function resetGame() {
  if (gameScreen.classList.contains('hidden')) return;
  startGame();
  inputLocked = false;
  updateWaitButton();
}

resetBtn.addEventListener('click', resetGame);

finaleResetBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  resetGame();
});

waitBtn.addEventListener('click', () => {
  if (waitBtn.disabled || !state || state.over || state.turn !== 'bonya') return;

  say('wait');          // реплика хозяйки остаётся в облачке
  clearHighlights();
  state.turn = 'vacuum';
  updateWaitButton();
  aiTimer = setTimeout(makeAiMove, 520);
});

rankToast.addEventListener('click', () => {
  clearTimeout(toastTimer);
  rankToast.classList.remove('show');
});

// Во время проезда сцена прозрачна для кликов (pointer-events: none) и ловим их на арене.
function handleFinaleClick(event) {
  if (endCutscene.classList.contains('hidden')) return;

  // Кнопку обрабатывает её собственный обработчик.
  if (event.target.closest('#finaleResetBtn')) return;

  // Во время проезда любой клик по доске пропускает анимацию.
  if (endCutscene.classList.contains('run')) {
    endFinale();
    return;
  }

  // После проезда перезапуск — по плашке или по кнопке в ней.
  if (event.target.closest('.finale-caption')) resetGame();
}

arena.addEventListener('click', handleFinaleClick);

endCutscene.addEventListener('keydown', (event) => {
  if (event.target === finaleResetBtn) return; // у кнопки свой click по Enter/пробелу
  if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (endCutscene.classList.contains('run')) endFinale();
    else resetGame();
  }
});

ranksHelpBtn.addEventListener('click', () => {
  const open = ranksHelpPanel.classList.toggle('open');
  ranksHelpBtn.setAttribute('aria-expanded', String(open));
  ranksHelpPanel.setAttribute('aria-hidden', String(!open));
});

resetStatsBtn.addEventListener('click', () => {
  const confirmed = confirm('Точно сбросить все победы и звание до «Новичок на коврике»?');
  if (!confirmed) return;
  totalGames = 0;
  wins = 0;
  saveStats();
  updateStatusCard();
});

startBtn.addEventListener('click', () => {
  if (startBtn.disabled) return;
  startBtn.disabled = true;
  ensureAudio(); // разблокировка Web Audio по жесту пользователя

  introScreen.classList.add('run');

  setTimeout(() => {
    playBark();
    introScreen.classList.add('flee');
  }, 1350);

  setTimeout(() => introScreen.classList.add('zoom'), 1950);

  setTimeout(() => {
    introScreen.classList.add('hidden'); // полностью display: none
    gameScreen.classList.remove('hidden');
    gameScreen.classList.add('appearing');
    startGame();
    inputLocked = true;
    updateWaitButton();
  }, 2500);

  setTimeout(() => {
    gameScreen.classList.remove('appearing');
    inputLocked = false;
    updateWaitButton();
  }, 3000);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  });
}

// Первичный рендер карточки звания ещё до начала партии.
updateStatusCard();
updateWaitButton();

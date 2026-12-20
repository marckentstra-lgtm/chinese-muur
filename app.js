import { newGame, guess, stop, canPick, maxLength, reference, label, serialize, restore, ranking } from './game.js';

const app = document.getElementById('app');
const live = document.getElementById('live');
const root = document.documentElement;
const THEMES = { auto: 'Automatisch', speeltafel: 'Speeltafel', muur: 'Bakstenen muur', epsteinbar: 'Epsteinbar', nacht: 'Nachtclub' };
const WORD = { higher: 'hoger', lower: 'lager', same: 'gelijk' };

let settings = { theme: 'auto', anim: true, haptic: true };
try { settings = { ...settings, ...JSON.parse(localStorage.getItem('cm-settings')) }; } catch {}
const save = () => { try { localStorage.setItem('cm-settings', JSON.stringify(settings)); } catch {} };

const dark = matchMedia('(prefers-color-scheme: dark)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const animate = () => settings.anim && !reduce.matches;

function applyTheme() {
  root.dataset.theme = settings.theme === 'auto' ? (dark.matches ? 'nacht' : 'epsteinbar') : settings.theme;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
}
dark.addEventListener('change', applyTheme);

let names = ['Speler 1', 'Speler 2'];
try {
  const n = JSON.parse(localStorage.getItem('cm-names'));
  if (Array.isArray(n) && n.length >= 2 && n.length <= 10 && n.every(x => typeof x === 'string')) names = n;
} catch {}
const saveNames = () => { try { localStorage.setItem('cm-names', JSON.stringify(names)); } catch {} };
let g = null, sel = null, side = 'right', msg = '', lastDraw = null, busy = false, totals = [], pending = null;
let ended = false, handoff = false, ov = null;

// Spelstand bewaren, zodat een herlaad of afgesloten app het spel niet wist.
function persist() {
  if (!g) return;
  try {
    localStorage.setItem('cm-game', JSON.stringify({ g: serialize(g), totals, msg, lastDraw, sel, side, pending, ended, handoff }));
  } catch {}
}
const clearGame = () => { try { localStorage.removeItem('cm-game'); } catch {} };
function load() {
  try {
    const d = JSON.parse(localStorage.getItem('cm-game'));
    const state = d && restore(d.g);
    if (!state) return false;
    g = state;
    totals = Array.isArray(d.totals) && d.totals.length === g.players.length
      ? d.totals.map(n => Number(n) || 0) : g.players.map(() => 0);
    msg = typeof d.msg === 'string' ? d.msg : '';
    lastDraw = d.lastDraw && d.lastDraw.rank ? d.lastDraw : null;
    side = d.side === 'left' ? 'left' : 'right';
    sel = Number.isInteger(d.sel) && d.sel >= 0 && d.sel < 5 && canPick(g, d.sel) ? d.sel : null;
    pending = d.pending && d.pending.r ? d.pending : null;
    ended = d.ended === true;
    handoff = d.handoff === true;
    busy = false;
    return true;
  } catch { return false; }
}

const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const isRed = c => c.suit === 1 || c.suit === 2;
const cardEl = (c, extra = '') =>
  h('span', { className: 'card' + (extra ? ' ' + extra : '') + (isRed(c) ? ' red' : ''), textContent: label(c) });
const settingsBtn = (back, inGame = false) =>
  h('button', { className: inGame ? 'menu' : 'link', textContent: inGame ? 'Menu' : 'Instellingen',
    onclick: () => settingsView(back, inGame) });
const slokken = n => `${n} ${n === 1 ? 'slok' : 'slokken'}`;
const wrongText = (r, dir) => r.type === 'equal'
  ? `${label(r.card)} is gelijk aan ${label(r.ref)}: dubbele slokken!`
  : dir === 'same'
    ? `${label(r.card)} is niet gelijk aan ${label(r.ref)}.`
    : `${label(r.card)} was niet ${WORD[dir]} dan ${label(r.ref)}.`;

function haptic() {
  if (!settings.haptic) return;
  if (navigator.vibrate) { navigator.vibrate([200, 80, 200]); return; }
  try {
    const tick = () => {
      const l = document.createElement('label');
      l.style.cssText = 'position:absolute;left:-9999px';
      const i = document.createElement('input');
      i.type = 'checkbox';
      i.setAttribute('switch', '');
      l.append(i);
      document.body.append(l);
      l.click();
      l.remove();
    };
    tick();
    setTimeout(tick, 120);
  } catch {}
}

function settingsView(back, inGame = false) {
  app.classList.toggle('game', false);
  app.replaceChildren(
    h('h1', { textContent: inGame ? 'Menu' : 'Instellingen' }),
    h('fieldset', {}, h('legend', { textContent: 'Thema' }),
      ...Object.entries(THEMES).map(([k, v]) => h('label', { className: 'opt' },
        h('input', { type: 'radio', name: 'theme', value: k, checked: settings.theme === k,
          onchange: () => { settings.theme = k; save(); applyTheme(); } }), v))),
    h('label', { className: 'opt' },
      h('input', { type: 'checkbox', checked: settings.anim,
        onchange: e => { settings.anim = e.target.checked; save(); } }), 'Animaties (kaart, bier, schudden)'),
    h('label', { className: 'opt' },
      h('input', { type: 'checkbox', checked: settings.haptic,
        onchange: e => { settings.haptic = e.target.checked; save(); } }), 'Trillen bij fout'),
    h('p', { className: 'note', textContent: 'Trillen werkt op iPhone mogelijk niet. Animaties staan ook uit als je telefoon "Beweging verminderen" aan heeft.' }),
    h('button', { className: 'primary', textContent: inGame ? 'Terug naar het spel' : 'Terug', onclick: back }),
    ...(inGame ? [
      h('button', { className: 'wide', textContent: 'Spel beëindigen', onclick: () => {
        if (confirm('Het spel beëindigen en de ranglijst tonen?')) results();
      } }),
      h('button', { className: 'wide', textContent: 'Nieuw spel', onclick: () => {
        if (!g.over && !confirm('Het huidige spel stopt. Opnieuw beginnen?')) return;
        clearGame();
        setup();
      } }),
    ] : []));
}

function startGame(list) {
  g = newGame(list.map((n, i) => n.trim() || 'Speler ' + (i + 1)));
  totals = g.players.map(() => 0);
  sel = null; side = 'right'; lastDraw = null; busy = false; pending = null; ended = false; handoff = false;
  msg = 'Kies een rij om te beginnen.';
  play();
}

function setup() {
  app.classList.toggle('game', false);
  const list = h('div');
  names.forEach((n, i) => list.append(h('div', { className: 'prow' },
    h('input', { value: n, ariaLabel: 'Naam speler ' + (i + 1),
      oninput: e => { names[i] = e.target.value; saveNames(); } }),
    h('button', { textContent: 'Verwijder', disabled: names.length <= 2,
      onclick: () => { names.splice(i, 1); saveNames(); setup(); } }))));
  app.replaceChildren(
    h('div', { className: 'head' }, h('h1', { textContent: 'Chinese Muur' }), settingsBtn(setup)),
    list,
    h('button', { className: 'wide', textContent: 'Speler toevoegen', disabled: names.length >= 10,
      onclick: () => { names.push('Speler ' + (names.length + 1)); saveNames(); setup(); } }),
    h('button', { className: 'primary', textContent: 'Start', onclick: () => startGame(names) }));
}

function flipIn(card) {
  document.querySelector('.draw').replaceChildren(
    h('div', { className: 'flip' }, h('div', { className: 'in' },
      h('span', { className: 'card big backface' }), cardEl(card, 'big face'))));
}

const BEER = `<svg viewBox="0 0 120 170" width="140" height="198" aria-hidden="true" focusable="false">
<defs><clipPath id="glass"><path d="M22 14H98L90 160Q89 166 83 166H37Q31 166 30 160Z"/></clipPath></defs>
<g clip-path="url(#glass)"><g class="level">
<rect x="0" y="30" width="120" height="150" fill="#e8a317"/>
<rect x="0" y="14" width="120" height="18" fill="#fff4d6"/>
<circle class="bub" cx="45" cy="150" r="3" fill="#fff4d6"/>
<circle class="bub b2" cx="65" cy="155" r="2.5" fill="#fff4d6"/>
<circle class="bub b3" cx="82" cy="148" r="3" fill="#fff4d6"/>
</g></g>
<path d="M22 14H98L90 160Q89 166 83 166H37Q31 166 30 160Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>
</svg>`;

const closeOv = () => { if (ov) { ov.remove(); ov = null; } };
const focusFirst = () => document.querySelector('#app button:not(:disabled)')?.focus();

// Na het slokken- of uitdeelscherm: eventueel naar het eindscherm.
function afterOverlay() {
  pending = null;
  persist();
  if (g.over) return results();
  focusFirst();
}

function showSips(r, dir) {
  closeOv();
  const name = g.players[r.player];
  const unit = r.sips === 1 ? 'slok' : 'slokken';
  ov = h('div', { className: 'overlay' + (animate() ? '' : ' still'), role: 'alertdialog', ariaModal: 'true',
    ariaLabel: `${name} drinkt ${r.sips} ${unit}` });
  ov.style.setProperty('--drop', Math.min(r.sips * 10, 90) + 'px');
  const glass = h('div');
  glass.innerHTML = BEER;
  const close = () => { closeOv(); afterOverlay(); };
  const ok = h('button', { className: 'primary', textContent: 'Gedronken, verder', onclick: close });
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  ov.append(
    h('div', { className: 'ov-who', textContent: `${name} drinkt` }),
    glass,
    h('div', { className: 'ov-num', textContent: String(r.sips) }),
    h('div', { className: 'ov-unit', textContent: unit }),
    h('div', { className: 'ov-why', textContent: wrongText(r, dir) }),
    ok);
  document.body.append(ov);
  ok.focus();
}

// Uitdelen: het glas vult zich, daarna tik je op namen om slokken te geven.
function showShare(r) {
  closeOv();
  const name = g.players[r.player];
  const others = g.players.map((_, i) => i).filter(i => i !== r.player);
  const give = others.map(() => 0);
  const left = () => r.share - give.reduce((a, b) => a + b, 0);
  const glass = h('div');
  glass.innerHTML = BEER;
  const info = h('div', { className: 'ov-why', ariaLive: 'polite' });
  const err = h('div', { className: 'err', ariaLive: 'polite' });
  const btns = others.map((pi, k) => {
    const n = h('span', { className: 'n', textContent: '0' });
    const b = h('button', { className: 'pick', onclick: () => {
      if (left() <= 0) { err.textContent = 'Alles is al verdeeld. Tik op Herstel om opnieuw te beginnen.'; return; }
      give[k]++;
      refresh();
    } }, h('span', { className: 'nm', textContent: g.players[pi] }), n);
    return { b, n, pi };
  });
  function refresh() {
    btns.forEach(({ b, n, pi }, k) => {
      n.textContent = String(give[k]);
      b.classList.toggle('has', give[k] > 0);
      b.ariaLabel = `${g.players[pi]}, ${slokken(give[k])}. Tik om een slok te geven.`;
    });
    info.textContent = `Tik op een naam. Nog te verdelen: ${left()}`;
    err.textContent = '';
  }
  const ok = h('button', { className: 'primary', textContent: 'Uitgedeeld, verder', onclick: () => {
    if (left() !== 0) { err.textContent = `Verdeel eerst alle slokken (nog ${left()}).`; return; }
    others.forEach((pi, k) => (totals[pi] += give[k]));
    closeOv();
    afterOverlay();
  } });
  ov = h('div', { className: 'overlay share' + (animate() ? ' fill' : ''), role: 'alertdialog', ariaModal: 'true',
      ariaLabel: `${name} mag ${slokken(r.share)} uitdelen` },
    h('div', { className: 'ov-who', textContent: `${name} deelt uit` }),
    glass,
    h('div', { className: 'ov-num', textContent: String(r.share) }),
    h('div', { className: 'ov-unit', textContent: r.share === 1 ? 'slok' : 'slokken' }),
    info,
    h('div', { className: 'picks' }, ...btns.map(x => x.b)),
    err,
    ok,
    h('button', { className: 'reset', textContent: 'Herstel', onclick: () => { give.fill(0); refresh(); } }));
  refresh();
  document.body.append(ov);
  ok.focus();
}

function showHandoff() {
  closeOv();
  const name = g.players[g.current];
  const ok = h('button', { className: 'primary', textContent: `Ik ben ${name}, verder`, onclick: () => {
    closeOv();
    handoff = false;
    persist();
    focusFirst();
  } });
  ov = h('div', { className: 'overlay', role: 'dialog', ariaModal: 'true', ariaLabel: `Geef de telefoon aan ${name}` },
    h('div', { className: 'ov-who', textContent: 'Geef de telefoon door aan' }),
    h('div', { className: 'ov-name', textContent: name }),
    h('div', { className: 'ov-why', textContent: `Begin bij een langste rij (${maxLength(g)} kaarten).` }),
    ok);
  document.body.append(ov);
  ok.focus();
}

function results() {
  closeOv();
  app.classList.toggle('game', false);
  ended = true;
  persist();
  const list = ranking(g.players, totals);
  app.replaceChildren(
    h('h1', { textContent: 'Einde van het spel' }),
    h('p', { className: 'note', textContent: (g.over ? 'De stapel is op.' : 'Het spel is beëindigd.') + ' Wie het meest dronk staat bovenaan.' }),
    h('ol', { className: 'rank' }, ...list.map(p => h('li', { className: p.rank === 1 ? 'first' : '' },
      h('span', { className: 'pos', textContent: `${p.rank}.` }),
      h('span', { className: 'nm', textContent: p.name }),
      h('span', { className: 'tot', textContent: slokken(p.total) })))),
    h('button', { className: 'primary', textContent: 'Nog een keer met dezelfde spelers', onclick: () => startGame(g.players) }),
    h('button', { className: 'wide', textContent: 'Terug naar het begin', onclick: () => { clearGame(); ended = false; setup(); } }));
  live.textContent = 'Einde van het spel. ' + list.map(p => `${p.rank}. ${p.name}, ${slokken(p.total)}`).join('. ');
}

function penalty(r, dir) {
  haptic();
  if (animate()) {
    app.classList.add('shake');
    setTimeout(() => app.classList.remove('shake'), 450);
  }
  showSips(r, dir);
}

function doGuess(dir) {
  if (busy) return;
  const r = guess(g, sel, side, dir);
  if (!r.card) {
    msg = r.type === 'over' ? 'Stapel is op: spel afgelopen.' : 'Dit kan nu niet.';
    if (r.type === 'over') { persist(); return results(); }
    return play();
  }
  lastDraw = r.card;
  const failed = r.type !== 'correct';
  if (!failed) {
    msg = r.share
      ? `Paaltje! ${label(r.card)} is gelijk aan ${label(r.ref)}. ${g.players[r.player]} deelt ${slokken(r.share)} uit.`
      : `Goed! ${label(r.card)} is ${WORD[dir]} dan ${label(r.ref)}.`;
    if (g.good >= 3) msg += ' Stop of ga door.';
  } else {
    totals[r.player] += r.sips;
    msg = `Fout! ${wrongText(r, dir)} ${g.players[r.player]} drinkt ${slokken(r.sips)} en blijft aan de beurt.`;
    sel = null;
  }
  if (g.over) msg += ' Stapel is op.';
  if (failed || r.share) pending = { r, dir };
  persist();
  const reveal = () => {
    busy = false;
    play();
    if (failed) penalty(r, dir);
    else if (r.share) showShare(r);
    else if (g.over) results();
  };
  if (animate()) {
    busy = true;
    flipIn(r.card);
    app.querySelectorAll('button').forEach(b => (b.disabled = true));
    setTimeout(reveal, 800);
  } else reveal();
}

// Zet de grens tussen de linker- en rechterhelft precies op het midden van de muurkaart.
function layoutZones() {
  document.querySelectorAll('.row').forEach(row => {
    const wall = row.querySelector('.wall');
    if (!wall) return;
    const rb = row.getBoundingClientRect(), wb = wall.getBoundingClientRect();
    const mid = wb.left + wb.width / 2 - rb.left;
    row.querySelector('.zone.l').style.width = mid + 'px';
    row.querySelector('.zone.r').style.width = (rb.width - mid) + 'px';
  });
}

function play() {
  app.classList.toggle('game', true);
  const small = matchMedia('(max-height: 700px)').matches;
  const W = small ? 30 : 34; // kaartbreedte, gelijk aan de CSS
  const avail = Math.min(innerWidth, 420) - 24 - 48;
  const board = h('div', { className: 'board' });
  g.rows.forEach((r, i) => {
    const cards = [...[...r.left].reverse().map(c => [c, false]), [r.wall, true], ...r.right.map(c => [c, false])];
    const step = cards.length > 1 ? (avail - W) / (cards.length - 1) : W + 2;
    const refCard = sel === i ? reference(g, i, side) : null;
    const pick = s => {
      if (busy || g.over) return;
      if (canPick(g, i)) { sel = i; side = s; } else msg = 'Begin bij een langste rij.';
      play();
    };
    const row = h('div', {
      className: 'row' + (sel === i ? ' sel' : '') + (!canPick(g, i) ? ' off' : '') + (step < W * 0.8 ? ' dense' : ''),
      role: 'group',
      ariaLabel: `Rij ${i + 1}, ${cards.length} kaarten`,
    });
    row.append(
      h('span', { className: 'arrow l' + (sel === i && side === 'left' ? ' on' : ''), ariaHidden: 'true', textContent: '‹' }),
      ...cards.map(([c, wall], k) => {
        const el = cardEl(c, [wall ? 'wall' : '', c === refCard ? 'ref' : ''].join(' ').trim());
        if (k && step < W + 2) el.style.marginLeft = (step - W) + 'px';
        return el;
      }),
      h('span', { className: 'arrow r' + (sel === i && side === 'right' ? ' on' : ''), ariaHidden: 'true', textContent: '›' }),
      h('button', { className: 'zone l', ariaLabel: `Rij ${i + 1}, links aanbouwen`,
        ariaPressed: String(sel === i && side === 'left'), onclick: () => pick('left') }),
      h('button', { className: 'zone r', ariaLabel: `Rij ${i + 1}, rechts aanbouwen`,
        ariaPressed: String(sel === i && side === 'right'), onclick: () => pick('right') }));
    board.append(row);
  });

  const bar = h('div', { className: 'bar', ariaLabel: 'Spelers en slokken' });
  g.players.forEach((p, i) => {
    const cur = i === g.current && !g.over;
    const chip = h('div', { className: 'chip' + (cur ? ' cur' : ''), textContent: `${p}: ${totals[i]}` });
    if (cur) chip.setAttribute('aria-current', 'true');
    bar.append(chip);
  });

  const noRow = sel === null || g.over;
  const hint = g.over ? ''
    : sel !== null ? `Vergelijk met: ${label(reference(g, sel, side))}`
    : !g.started ? 'Begin bij een langste rij: tik links of rechts.'
    : 'Kies een rij: tik links of rechts.';
  const slot = h('div', { className: 'draw', ariaHidden: 'true' },
    lastDraw ? cardEl(lastDraw, 'big') : h('span', { className: 'card big back' }));

  app.replaceChildren(
    h('div', { className: 'top' },
      h('div', {},
        h('div', { className: 'who', textContent: g.over ? 'Spel afgelopen' : g.players[g.current] }),
        h('div', { className: 'sub' },
          h('span', { className: 'dots', role: 'img', ariaLabel: `${g.good} van 3 goed` },
            ...[0, 1, 2].map(k => h('i', { className: k < g.good ? 'on' : '' }))),
          g.good > 3 ? ` +${g.good - 3}` : '', ` · Stapel ${g.deck.length}`)),
      settingsBtn(play, true)),
    bar,
    board,
    h('div', { className: 'info' }, slot,
      h('div', {}, h('div', { className: 'hint', textContent: hint }), h('div', { className: 'msg', textContent: msg }))),
    h('div', { className: 'guesses', role: 'group', ariaLabel: 'Hoger, gelijk of lager' },
      h('button', { className: 'guess', disabled: noRow, onclick: () => doGuess('higher') },
        h('span', { ariaHidden: 'true', textContent: '▲ ' }), 'Hoger'),
      h('button', { className: 'guess paaltje', textContent: 'Paaltje', disabled: noRow, onclick: () => doGuess('same') }),
      h('button', { className: 'guess', disabled: noRow, onclick: () => doGuess('lower') },
        h('span', { ariaHidden: 'true', textContent: '▼ ' }), 'Lager')),
    h('button', { className: 'stop', textContent: 'Stop en geef door', disabled: g.good < 3 || g.over, onclick: () => {
      const who = g.players[g.current];
      stop(g); sel = null; handoff = true;
      msg = `${who} stopt. ${g.players[g.current]} is aan de beurt.`;
      play();
      showHandoff();
    } }));
  layoutZones();
  live.textContent = msg;
  persist();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
applyTheme();
addEventListener('resize', () => { if (g && app.classList.contains('game')) layoutZones(); });
if (load()) {
  if (ended) results();
  else {
    play();
    if (pending) {
      try { pending.r.type === 'correct' ? showShare(pending.r) : showSips(pending.r, pending.dir); }
      catch { pending = null; }
    } else if (g.over) results();
    else if (handoff) showHandoff();
  }
} else setup();

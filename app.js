import { newGame, guess, stop, canPick, maxLength, reference, label, serialize, restore } from './game.js';

const app = document.getElementById('app');
const live = document.getElementById('live');
const root = document.documentElement;
const THEMES = { auto: 'Automatisch', speeltafel: 'Speeltafel', muur: 'Bakstenen muur', epsteinbar: 'Epsteinbar', nacht: 'Nachtclub' };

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

// Spelstand bewaren, zodat een herlaad of afgesloten app het spel niet wist.
function persist() {
  if (!g) return;
  try {
    localStorage.setItem('cm-game', JSON.stringify({ g: serialize(g), totals, msg, lastDraw, sel, side, pending }));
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
const settingsBtn = back =>
  h('button', { className: 'link', textContent: 'Instellingen', onclick: () => settingsView(back) });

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

function settingsView(back) {
  app.replaceChildren(
    h('h1', { textContent: 'Instellingen' }),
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
    h('button', { className: 'primary', textContent: 'Terug', onclick: back }));
}

function setup() {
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
    h('button', { className: 'primary', textContent: 'Start', onclick: () => {
      g = newGame(names.map((n, i) => n.trim() || 'Speler ' + (i + 1)));
      totals = g.players.map(() => 0);
      sel = null; side = 'right'; lastDraw = null; busy = false; pending = null;
      msg = 'Kies een rij om te beginnen.';
      play();
    } }));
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

function showSips(r, dir) {
  const eq = r.type === 'equal';
  const name = g.players[r.player];
  const word = dir === 'higher' ? 'hoger' : 'lager';
  const unit = r.sips === 1 ? 'slok' : 'slokken';
  const ov = h('div', { className: 'overlay' + (animate() ? '' : ' still'), role: 'alertdialog', ariaModal: 'true',
    ariaLabel: `${name} drinkt ${r.sips} ${unit}` });
  ov.style.setProperty('--drop', Math.min(r.sips * 10, 90) + 'px');
  const glass = h('div');
  glass.innerHTML = BEER;
  const close = () => {
    ov.remove();
    pending = null;
    persist();
    document.querySelector('#app button:not(:disabled)')?.focus();
  };
  const ok = h('button', { className: 'primary', textContent: 'Gedronken, verder', onclick: close });
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  ov.append(
    h('div', { className: 'ov-who', textContent: `${name} drinkt` }),
    glass,
    h('div', { className: 'ov-num', textContent: String(r.sips) }),
    h('div', { className: 'ov-unit', textContent: unit }),
    h('div', { className: 'ov-why', textContent: eq
      ? `Gelijk: ${label(r.card)} = ${label(r.ref)}. Dubbele slokken!`
      : `${label(r.card)} was niet ${word} dan ${label(r.ref)}.` }),
    ok);
  document.body.append(ov);
  ok.focus();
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
    return play();
  }
  lastDraw = r.card;
  const word = dir === 'higher' ? 'hoger' : 'lager';
  const failed = r.type !== 'correct';
  if (!failed) {
    msg = `Goed! ${label(r.card)} is ${word} dan ${label(r.ref)}.` + (g.good >= 3 ? ' Stop of ga door.' : '');
  } else {
    const eq = r.type === 'equal';
    totals[r.player] += r.sips;
    msg = `Fout! ${label(r.card)} ${eq ? 'is gelijk aan' : 'was niet ' + word + ' dan'} ${label(r.ref)}. ` +
      `${g.players[r.player]} drinkt ${r.sips} ${r.sips === 1 ? 'slok' : 'slokken'}${eq ? ' (dubbel)' : ''} en blijft aan de beurt.`;
    sel = null;
  }
  if (g.over) msg += ' Stapel is op: spel afgelopen.';
  if (failed) pending = { r, dir };
  persist();
  const reveal = () => { busy = false; play(); if (failed) penalty(r, dir); };
  if (animate()) {
    busy = true;
    flipIn(r.card);
    app.querySelectorAll('button').forEach(b => (b.disabled = true));
    setTimeout(reveal, 800);
  } else reveal();
}

function play() {
  const board = h('div');
  // Kaarten schuiven pas over elkaar als de rij niet meer past. De referentiekaart
  // krijgt een rand en ligt altijd bovenop, aan beide kanten van de muur.
  const avail = Math.min(innerWidth, 420) - 40;
  g.rows.forEach((r, i) => {
    const cards = [...[...r.left].reverse().map(c => [c, false]), [r.wall, true], ...r.right.map(c => [c, false])];
    const step = cards.length > 1 ? (avail - 34) / (cards.length - 1) : 36;
    const refCard = sel === i ? reference(g, i, side) : null;
    const row = h('button', {
      className: 'row' + (sel === i ? ' sel' : '') + (!canPick(g, i) ? ' off' : '') + (step < 30 ? ' dense' : ''),
      ariaLabel: `Rij ${i + 1}, ${cards.length} kaarten`,
      onclick: e => {
        if (busy || g.over) return;
        if (canPick(g, i)) {
          sel = i;
          // Tik links of rechts van de muurkaart kiest de kant (niet bij toetsenbord: detail is dan 0).
          const wall = e.currentTarget.querySelector('.wall');
          if (e.detail > 0 && wall) {
            const w = wall.getBoundingClientRect();
            side = e.clientX < w.left + w.width / 2 ? 'left' : 'right';
          }
        } else msg = 'Begin bij een langste rij.';
        play();
      },
    });
    cards.forEach(([c, wall], k) => {
      const el = cardEl(c, [wall ? 'wall' : '', c === refCard ? 'ref' : ''].join(' ').trim());
      if (k && step < 36) el.style.marginLeft = (step - 34) + 'px';
      row.append(el);
    });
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
  const hint = g.over ? '' : sel !== null ? `Vergelijk met: ${label(reference(g, sel, side))}`
    : !g.started ? `Begin bij een langste rij (${maxLength(g)}). Tik links of rechts van de muurkaart.`
    : 'Kies een rij: tik links of rechts van de muurkaart.';
  const slot = h('div', { className: 'draw', ariaHidden: 'true' },
    lastDraw ? cardEl(lastDraw, 'big') : h('span', { className: 'card big back' }));

  app.replaceChildren(
    h('div', { className: 'top' },
      h('div', {}, h('div', { className: 'who', textContent: g.over ? 'Spel afgelopen' : g.players[g.current] }),
        h('div', { textContent: `Goed op rij: ${g.good} / 3` })),
      h('div', { className: 'right' }, h('div', { textContent: `Stapel: ${g.deck.length}` }),
        settingsBtn(play))),
    bar,
    board,
    h('div', { className: 'info' }, slot,
      h('div', {}, h('div', { className: 'hint', textContent: hint }), h('div', { className: 'msg', textContent: msg }))),
    h('div', { className: 'group' },
      h('div', { className: 'glabel', textContent: 'Kant van de muur' }),
      h('div', { className: 'seg' },
        h('button', { textContent: 'Links', className: side === 'left' ? 'on' : '', disabled: noRow, onclick: () => { side = 'left'; play(); } }),
        h('button', { textContent: 'Rechts', className: side === 'right' ? 'on' : '', disabled: noRow, onclick: () => { side = 'right'; play(); } }))),
    h('div', { className: 'group' },
      h('div', { className: 'glabel', textContent: 'Is de volgende kaart hoger of lager?' }),
      h('div', { className: 'seg' },
        h('button', { className: 'guess', disabled: noRow, onclick: () => doGuess('higher') },
          h('span', { ariaHidden: 'true', textContent: '▲ ' }), 'Hoger'),
        h('button', { className: 'guess', disabled: noRow, onclick: () => doGuess('lower') },
          h('span', { ariaHidden: 'true', textContent: '▼ ' }), 'Lager'))),
    h('div', { className: 'two' },
      h('button', { textContent: 'Stop en geef door', disabled: g.good < 3 || g.over, onclick: () => {
        const who = g.players[g.current];
        stop(g); sel = null;
        msg = `${who} stopt. ${g.players[g.current]} is aan de beurt.`;
        play();
      } }),
      h('button', { textContent: 'Nieuw spel', onclick: () => {
        if (!g.over && !confirm('Het huidige spel stopt. Opnieuw beginnen?')) return;
        clearGame();
        setup();
      } })));
  live.textContent = msg;
  persist();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
applyTheme();
if (load()) {
  play();
  if (pending) { try { showSips(pending.r, pending.dir); } catch { pending = null; } }
} else setup();

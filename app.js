import { newGame, guess, stop, canPick, maxLength, reference, label } from './game.js';

const app = document.getElementById('app');
let names = ['Speler 1', 'Speler 2'];
let g = null, sel = null, side = 'right', msg = '';

const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

function setup() {
  const list = h('div');
  names.forEach((n, i) => list.append(h('div', { className: 'prow' },
    h('input', { value: n, ariaLabel: 'Naam speler ' + (i + 1), oninput: e => (names[i] = e.target.value) }),
    h('button', { textContent: 'Verwijder', disabled: names.length <= 2,
      onclick: () => { names.splice(i, 1); setup(); } }))));
  app.replaceChildren(
    h('h1', { textContent: 'Chinese Muur' }), list,
    h('button', { textContent: 'Speler toevoegen', disabled: names.length >= 10,
      onclick: () => { names.push('Speler ' + (names.length + 1)); setup(); } }),
    h('button', { className: 'primary', textContent: 'Start', onclick: () => {
      g = newGame(names.map((n, i) => n.trim() || 'Speler ' + (i + 1)));
      sel = null; side = 'right'; msg = 'Kies een rij om te beginnen.'; play();
    } }));
}

function doGuess(dir) {
  const r = guess(g, sel, side, dir);
  const word = dir === 'higher' ? 'hoger' : 'lager';
  if (r.type === 'correct') {
    msg = `Goed! ${label(r.card)} is ${word} dan ${label(r.ref)}.` + (g.good >= 3 ? ' Stop of ga door.' : '');
  } else if (r.type === 'wrong' || r.type === 'equal') {
    const eq = r.type === 'equal';
    msg = `Fout! ${label(r.card)} ${eq ? 'is gelijk aan' : 'was niet ' + word + ' dan'} ${label(r.ref)}. ` +
      `${g.players[r.player]} drinkt ${r.sips} ${r.sips === 1 ? 'slok' : 'slokken'}${eq ? ' (dubbel)' : ''}.`;
    sel = null;
  }
  if (g.over) msg += ' Stapel is op: spel afgelopen.';
  play();
}

function play() {
  const board = h('div');
  g.rows.forEach((r, i) => {
    const cards = [...[...r.left].reverse().map(c => [c, false]), [r.wall, true], ...r.right.map(c => [c, false])];
    const row = h('button', {
      className: 'row' + (sel === i ? ' sel' : '') + (!canPick(g, i) ? ' off' : ''),
      ariaLabel: `Rij ${i + 1}, ${cards.length} kaarten`,
      onclick: () => { if (g.over) return; if (canPick(g, i)) sel = i; else msg = 'Begin bij een langste rij.'; play(); },
    });
    cards.forEach(([c, wall], k) => {
      const el = h('span', { className: 'card' + (wall ? ' wall' : '') + (c.suit === 1 || c.suit === 2 ? ' red' : ''), textContent: label(c) });
      if (k && cards.length > 7) el.style.marginLeft = '-14px';
      row.append(el);
    });
    board.append(row);
  });

  const noRow = sel === null || g.over;
  const hint = g.over ? '' : sel !== null ? `Vergelijk met: ${label(reference(g, sel, side))}`
    : !g.started ? `Begin bij een langste rij (${maxLength(g)}).` : 'Kies een rij.';

  app.replaceChildren(
    h('div', { className: 'top' },
      h('div', {}, h('div', { className: 'who', textContent: g.over ? 'Spel afgelopen' : g.players[g.current] }),
        h('div', { textContent: `Goed op rij: ${g.good} / 3` })),
      h('div', { textContent: `Stapel: ${g.deck.length}` })),
    board,
    h('div', { className: 'hint', textContent: hint }),
    h('div', { className: 'ctl' },
      h('button', { textContent: 'Links', className: side === 'left' ? 'on' : '', disabled: noRow, onclick: () => { side = 'left'; play(); } }),
      h('button', { textContent: 'Rechts', className: side === 'right' ? 'on' : '', disabled: noRow, onclick: () => { side = 'right'; play(); } }),
      h('button', { textContent: 'Hoger', disabled: noRow, onclick: () => doGuess('higher') }),
      h('button', { textContent: 'Lager', disabled: noRow, onclick: () => doGuess('lower') })),
    h('button', { className: 'wide', textContent: 'Stop en geef door', disabled: g.good < 3 || g.over,
      onclick: () => { const who = g.players[g.current]; stop(g); sel = null; msg = `${who} stopt. ${g.players[g.current]} is aan de beurt.`; play(); } }),
    h('div', { className: 'msg', ariaLive: 'polite', textContent: msg }),
    h('button', { className: 'wide', textContent: 'Nieuw spel', onclick: setup }));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
setup();

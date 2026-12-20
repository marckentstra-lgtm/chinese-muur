export const SUITS = ['♠', '♥', '♦', '♣'];
const FACES = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export const SHARE_SIPS = 3; // slokken uitdelen bij een goede Paaltje

export const label = c => (FACES[c.rank] ?? c.rank) + SUITS[c.suit];
export const rowLength = r => r.left.length + 1 + r.right.length;

export function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newDeck(rnd) {
  const d = [];
  for (let suit = 0; suit < 4; suit++)
    for (let rank = 2; rank <= 14; rank++) d.push({ rank, suit }); // aas = 14
  return shuffle(d, rnd);
}

export function newGame(players, rnd = Math.random) {
  const deck = newDeck(rnd);
  const rows = Array.from({ length: 5 }, () => ({ left: [], wall: deck.pop(), right: [] }));
  return { players, deck, rows, current: 0, good: 0, started: false, over: false, rnd };
}

export const maxLength = g => Math.max(...g.rows.map(rowLength));

// Begin van de beurt: alleen langste rijen. Na een goede gok: vrij.
export const canPick = (g, i) => g.started || rowLength(g.rows[i]) === maxLength(g);

export function reference(g, i, side) {
  const r = g.rows[i];
  return r[side].length ? r[side].at(-1) : r.wall;
}

function endTurn(g) {
  g.current = (g.current + 1) % g.players.length;
  g.good = 0;
  g.started = false;
}

// dir: 'higher' | 'lower' | 'same' (Paaltje).
// Hoger/lager met een gelijke kaart is fout met dubbele slokken.
// Paaltje met een gelijke kaart is goed en deelt SHARE_SIPS slokken uit.
export function guess(g, i, side, dir) {
  if (g.over || !canPick(g, i)) return { type: 'illegal' };
  if (!g.deck.length) { g.over = true; return { type: 'over' }; }
  const ref = reference(g, i, side);
  const card = g.deck.pop();
  const equal = card.rank === ref.rank;
  const correct = dir === 'same'
    ? equal
    : !equal && (dir === 'higher' ? card.rank > ref.rank : card.rank < ref.rank);
  const player = g.current;

  if (correct) {
    g.rows[i][side].push(card);
    g.good++;
    g.started = true;
    if (!g.deck.length) g.over = true;
    return { type: 'correct', card, ref, share: dir === 'same' ? SHARE_SIPS : 0, player };
  }

  const r = g.rows[i];
  const sips = rowLength(r) * (equal ? 2 : 1);
  g.deck.push(...r.left, r.wall, ...r.right, card);
  shuffle(g.deck, g.rnd);
  g.rows[i] = { left: [], wall: g.deck.pop(), right: [] };
  g.good = 0;
  g.started = false; // zelfde speler blijft aan de beurt en begint opnieuw bij een langste rij
  return { type: equal ? 'equal' : 'wrong', card, ref, sips, player };
}

export function stop(g) {
  if (g.good < 3 || g.over) return false;
  endTurn(g);
  return true;
}

// Ranglijst: meeste slokken bovenaan, gelijke totalen delen dezelfde plaats.
export function ranking(players, totals) {
  const list = players.map((name, i) => ({ name, total: totals[i] ?? 0 }))
    .sort((a, b) => b.total - a.total);
  return list.map(p => ({ ...p, rank: 1 + list.filter(q => q.total > p.total).length }));
}

// Opslaan en herstellen (de rnd-functie kan niet naar JSON).
export function serialize(g) {
  const { rnd, ...rest } = g;
  return rest;
}

export function restore(d, rnd = Math.random) {
  const ok = d && Array.isArray(d.players) && d.players.length >= 2 && Array.isArray(d.deck)
    && Array.isArray(d.rows) && d.rows.length === 5
    && d.rows.every(r => r && r.wall && Array.isArray(r.left) && Array.isArray(r.right))
    && Number.isInteger(d.current) && d.current >= 0 && d.current < d.players.length;
  return ok ? { ...d, rnd } : null;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, guess, stop, rowLength, canPick, reference, serialize, restore, ranking, SHARE_SIPS } from '../game.js';

const c = (rank, suit = 0) => ({ rank, suit });
function rig(wall, next) {
  const g = newGame(['A', 'B']);
  g.rows[0].wall = wall;
  g.deck.push(next); // bovenop de stapel
  return g;
}

test('gelijk bij hoger/lager telt als goed en deelt niets uit', () => {
  const g = rig(c(7), c(7, 1));
  const r = guess(g, 0, 'right', 'higher');
  assert.equal(r.type, 'correct');
  assert.equal(r.equal, true);
  assert.equal(r.share, 0);
  assert.equal(rowLength(g.rows[0]), 2);
  assert.equal(g.good, 1);
});

test('paaltje goed: deelt de rijlengte uit', () => {
  const g = rig(c(7), c(7, 1));
  g.rows[0].left.push(c(3));
  const r = guess(g, 0, 'right', 'same');
  assert.equal(r.type, 'correct');
  assert.equal(r.share, 3);
});

test('paaltje fout: slokken = rijlengte', () => {
  const g = rig(c(7), c(9));
  g.rows[0].right.push(c(5));
  g.deck.push(c(9));
  const r = guess(g, 0, 'right', 'same');
  assert.equal(r.type, 'wrong');
  assert.equal(r.sips, 2);
  assert.equal(g.current, 0);
});

test('huisregel: gelijk bij hoger deelt uit als shareOnAnyEqual aan staat', () => {
  RULES.shareOnAnyEqual = true;
  try {
    assert.equal(guess(rig(c(7), c(7, 1)), 0, 'right', 'higher').share, 2);
  } finally { RULES.shareOnAnyEqual = false; }
});

test('hoger op een aas: gelijke aas is goed, lagere kaart is fout', () => {
  assert.equal(guess(rig(c(14), c(14, 1)), 0, 'right', 'higher').type, 'correct');
  assert.equal(guess(rig(c(14), c(5)), 0, 'right', 'higher').type, 'wrong');
});

test('ranglijst: meeste slokken bovenaan, gelijke totalen delen plaats', () => {
  const r = ranking(['A', 'B', 'C', 'D'], [3, 9, 3, 0]);
  assert.deepEqual(r.map(p => p.name), ['B', 'A', 'C', 'D']);
  assert.deepEqual(r.map(p => p.rank), [1, 2, 2, 4]);
});

test('aas is de hoogste kaart', () => {
  assert.equal(guess(rig(c(13), c(14)), 0, 'right', 'higher').type, 'correct');
});

test('fout: rij terug, nieuwe muurkaart, zelfde speler blijft aan de beurt', () => {
  const g = rig(c(7), c(2));
  const before = g.deck.length;
  assert.equal(guess(g, 0, 'left', 'higher').type, 'wrong');
  assert.equal(rowLength(g.rows[0]), 1);
  assert.equal(g.current, 0);
  assert.equal(g.good, 0);
  assert.equal(g.started, false);
  assert.equal(g.deck.length, before);
});

test('slokken = rijlengte inclusief muurkaart', () => {
  const g = rig(c(7), c(2));
  g.rows[0].right.push(c(5));
  assert.equal(guess(g, 0, 'right', 'higher').sips, 2);
});

test('volgende speler begint bij een langste rij', () => {
  const g = newGame(['A', 'B']);
  g.rows[1].right.push(c(9));
  assert.equal(canPick(g, 0), false);
  assert.equal(canPick(g, 1), true);
});

test('stoppen kan pas na 3 goed', () => {
  const g = newGame(['A', 'B']);
  assert.equal(stop(g), false);
  g.good = 3;
  assert.equal(stop(g), true);
  assert.equal(g.current, 1);
});

test('stand blijft behouden na opslaan en herstellen via JSON', () => {
  const g = newGame(['A', 'B']);
  g.rows[0].right.push(c(5));
  g.good = 2;
  g.current = 1;
  const copy = restore(JSON.parse(JSON.stringify(serialize(g))));
  assert.deepEqual(serialize(copy), serialize(g));
  assert.equal(typeof copy.rnd, 'function');
  assert.notEqual(guess(copy, 0, 'right', 'higher').type, 'illegal');
});

test('ongeldige opgeslagen stand wordt geweigerd', () => {
  assert.equal(restore(null), null);
  assert.equal(restore({ players: ['A'], deck: [], rows: [], current: 0 }), null);
});

test('linkerkant: referentie is de buitenste linkerkaart', () => {
  const g = newGame(['A', 'B']);
  g.rows[0].left.push(c(3), c(9));
  assert.equal(reference(g, 0, 'left').rank, 9);
  assert.equal(reference(g, 0, 'right'), g.rows[0].wall);
});

test('laatste goede kaart beëindigt het spel, daarna kan niets meer', () => {
  const g = rig(c(7), c(13));
  g.deck = [c(13)];
  assert.equal(guess(g, 0, 'right', 'higher').type, 'correct');
  assert.equal(g.over, true);
  assert.equal(guess(g, 0, 'right', 'higher').type, 'illegal');
});

test('lege stapel bij een gok: spel is over', () => {
  const g = newGame(['A', 'B']);
  g.deck = [];
  assert.equal(guess(g, 0, 'right', 'higher').type, 'over');
  assert.equal(g.over, true);
});

test('paaltje goed: kaart in de rij en 3 slokken uitdelen', () => {
  const g = rig(c(7), c(7, 1));
  const r = guess(g, 0, 'right', 'same');
  assert.equal(r.type, 'correct');
  assert.equal(r.share, SHARE_SIPS);
  assert.equal(SHARE_SIPS, 3);
  assert.equal(rowLength(g.rows[0]), 2);
  assert.equal(g.good, 1);
});

test('paaltje fout: normale slokken = rijlengte, zelfde speler', () => {
  const g = rig(c(7), c(9));
  g.rows[0].right.push(c(5));
  g.deck.push(c(9));
  const r = guess(g, 0, 'right', 'same');
  assert.equal(r.type, 'wrong');
  assert.equal(r.sips, 2);
  assert.equal(g.current, 0);
});

test('hoger of lager goed deelt niets uit', () => {
  assert.equal(guess(rig(c(7), c(9)), 0, 'right', 'higher').share, 0);
});

test('hoger op een aas: gelijke aas is dubbel fout, lagere kaart is fout', () => {
  assert.equal(guess(rig(c(14), c(14, 1)), 0, 'right', 'higher').type, 'equal');
  assert.equal(guess(rig(c(14), c(5)), 0, 'right', 'higher').type, 'wrong');
});

test('ranglijst: meeste slokken bovenaan, gelijke totalen delen plaats', () => {
  const r = ranking(['A', 'B', 'C', 'D'], [3, 9, 3, 0]);
  assert.deepEqual(r.map(p => p.name), ['B', 'A', 'C', 'D']);
  assert.deepEqual(r.map(p => p.rank), [1, 2, 2, 4]);
});

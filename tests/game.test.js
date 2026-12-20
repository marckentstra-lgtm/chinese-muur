import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, guess, stop, rowLength, canPick } from '../game.js';

const c = (rank, suit = 0) => ({ rank, suit });
function rig(wall, next) {
  const g = newGame(['A', 'B']);
  g.rows[0].wall = wall;
  g.deck.push(next); // bovenop de stapel
  return g;
}

test('gelijk is fout met dubbele slokken', () => {
  const r = guess(rig(c(7), c(7, 1)), 0, 'right', 'higher');
  assert.equal(r.type, 'equal');
  assert.equal(r.sips, 2);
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

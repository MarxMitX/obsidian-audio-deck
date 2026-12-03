import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clamp01, fmtTime, normalizeRoot, noteName, percent } from '../src/utils';

test('clamp01', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0.25), 0.25);
  assert.equal(clamp01(3), 1);
});

test('fmtTime', () => {
  assert.equal(fmtTime(0), '0:00');
  assert.equal(fmtTime(65.9), '1:05');
  assert.equal(fmtTime(3725), '1:02:05');
  assert.equal(fmtTime(NaN), '–:––');
  assert.equal(fmtTime(-1), '–:––');
});

test('normalizeRoot', () => {
  assert.equal(normalizeRoot(' /Audio/Music/ '), 'Audio/Music');
  assert.equal(normalizeRoot('Audio\\Music'), 'Audio/Music');
  assert.equal(normalizeRoot(''), null);
  assert.equal(normalizeRoot('/'), null);
  assert.equal(normalizeRoot(undefined), null);
});

test('noteName', () => {
  assert.equal(noteName('Sessions/Session 12.md'), 'Session 12');
  assert.equal(noteName('Top.md'), 'Top');
});

test('percent', () => {
  assert.equal(percent(0.754), '75 %');
  assert.equal(percent(1), '100 %');
});

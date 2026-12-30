import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { angleDiff, fit, isClear, pick } from '../match.js';

const root = new URL('../', import.meta.url);
const photos = JSON.parse(readFileSync(new URL('photos.json', root)));
const views = [
  { w: 1440, h: 900 },
  { w: 1920, h: 1080 },
  { w: 2560, h: 1080 },
  { w: 1024, h: 768 },
];

function* grid(view, n = 12) {
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) yield { x: ((i + 0.5) / n) * view.w, y: ((j + 0.5) / n) * view.h };
}

test('angleDiff wraps around ±180', () => {
  assert.equal(angleDiff(179, -179), 2);
  assert.equal(angleDiff(-90, 270), 0);
  assert.equal(angleDiff(0, 180), 180);
});

test('photo data is complete and the files exist', () => {
  assert.equal(photos.length, 600);
  assert.equal(new Set(photos.map((p) => p.source)).size, 600);
  for (const p of photos) {
    assert.ok(p.license && p.artist && p.source.startsWith('https://commons.wikimedia.org/'), p.file);
    assert.ok(existsSync(new URL(`photos/${p.file}`, root)), `${p.file} is missing`);
  }
});

for (const view of views) {
  test(`${view.w}×${view.h}: every position has photos with a close face and an accurate gaze`, () => {
    for (const cursor of grid(view)) {
      const fits = photos.map((p) => [p, fit(p, cursor, view)]).filter(([, f]) => f);
      for (const [p, f] of fits) {
        assert.ok(f.x <= 0.01 && f.y <= 0.01, 'no gap at the top or left');
        assert.ok(f.x + p.w * f.scale >= view.w - 0.01 && f.y + p.h * f.scale >= view.h - 0.01, 'no gap at the bottom or right');
      }
      const good = fits.filter(([, f]) => isClear(f)).length;
      assert.ok(good >= 5, `(${cursor.x | 0}, ${cursor.y | 0}) has only ${good} clear photos`);
    }
  });
}

test('phone portrait: picked photos have an accurate gaze and a face that is not too far', () => {
  const view = { w: 390, h: 844 };
  for (const cursor of grid(view, 24)) {
    for (const r of [0, 0.5, 0.99]) {
      const f = pick(photos, cursor, view, [], () => r);
      assert.ok(f.error <= 3 && f.reach <= 0.65, `(${cursor.x | 0}, ${cursor.y | 0}) ${f.photo.file} error ${f.error}°, reach ${f.reach}`);
    }
  }
});

test('every usable photo is shown before any repeats, and repeats start with the oldest', () => {
  const cursor = { x: 700, y: 400 };
  const usable = photos.filter((p) => {
    const f = fit(p, cursor, views[0]);
    return f && isClear(f);
  }).length;
  let history = [];
  for (let i = 0; i < usable; i++) {
    const { photo } = pick(photos, cursor, views[0], history);
    assert.ok(!history.includes(photo.file), `repeated after ${i} photos`);
    history = [photo.file, ...history];
  }
  const { photo } = pick(photos, cursor, views[0], history);
  assert.ok(history.indexOf(photo.file) >= Math.floor(usable * 0.6), 'repeated a recent photo');
});

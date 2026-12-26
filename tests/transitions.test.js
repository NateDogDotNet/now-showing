import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../js/settings.js';
import { transitionFor } from '../js/transitions.js';

const STYLES = ['crossfade', 'cut', 'fadeblack', 'slide', 'push', 'zoom'];
const settings = (extra = {}) => ({ ...defaults(), crossfadeMs: 4000, ...extra });
/** A repeatable stand-in for Math.random (mulberry32). */
const seeded = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('each setting gives its style length easing and direction', () => {
  for (const style of STYLES.filter((s) => s !== 'cut')) {
    assert.deepEqual(transitionFor(settings({ transition: style, transitionEasing: 'ease-in', transitionDirection: 'up' })), { style, ms: 4000, easing: 'ease-in', direction: 'up' });
  }
  assert.deepEqual(transitionFor(settings()), { style: 'crossfade', ms: 4000, easing: 'ease', direction: 'left' });
});

test('a cut and a zero length change at once', () => {
  assert.equal(transitionFor(settings({ transition: 'cut' })).ms, 0);
  assert.equal(transitionFor(settings({ transition: 'cut' })).style, 'cut');
  for (const transition of [...STYLES, 'random']) {
    const got = transitionFor(settings({ transition, crossfadeMs: 0 }), { random: seeded(1) });
    assert.deepEqual([got.style, got.ms], ['cut', 0], transition);
  }
});

test('under reduced motion every style changes at once and nothing is held for it', () => {
  for (const transition of [...STYLES, 'random']) {
    const got = transitionFor(settings({ transition }), { reducedMotion: true, random: seeded(2) });
    assert.deepEqual([got.style, got.ms], ['crossfade', 0], transition);
  }
});

test('the random mix draws only chosen styles and never one twice running', () => {
  const random = seeded(3);
  const mix = ['slide', 'push', 'zoom'];
  const counts = { slide: 0, push: 0, zoom: 0 };
  let last = null;
  for (let i = 0; i < 3000; i++) {
    const { style, ms } = transitionFor(settings({ transition: 'random', transitionMix: mix }), { last, random });
    assert.ok(mix.includes(style), style);
    assert.notEqual(style, last);
    assert.equal(ms, 4000);
    counts[style]++;
    last = style;
  }
  for (const n of Object.values(counts)) assert.ok(n >= 900 && n <= 1100, JSON.stringify(counts));
  const one = settings({ transition: 'random', transitionMix: ['zoom'] });
  assert.equal(transitionFor(one, { last: 'zoom', random }).style, 'zoom', 'one style may follow itself');
  assert.equal(transitionFor(settings({ transition: 'random', transitionMix: [] }), { random }).style, 'crossfade');
  assert.equal(transitionFor(settings({ transition: 'random', transitionMix: ['cut'] }), { random }).ms, 0, 'a drawn cut takes no time');
});

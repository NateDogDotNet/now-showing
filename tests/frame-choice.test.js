import test from 'node:test';
import assert from 'node:assert/strict';
import { frameInForce } from '../js/frame-choice.js';
import { defaults } from '../js/settings.js';

test('with default settings the frame in force is the one chosen in Settings', () => {
  const at = { poster: null, session: null, date: new Date(2026, 5, 1, 12) };
  assert.equal(frameInForce(defaults(), at), 'marquee');
  for (const frameId of ['marquee', 'marquee-narrow', 'marquee-glow', 'none', 'custom']) {
    const settings = { ...defaults(), frameId };
    assert.equal(frameInForce(settings, at), frameId);
    assert.equal(frameInForce(settings, { poster: { title: 'x' }, session: { ratingKey: '1' }, date: at.date }), frameId);
  }
  assert.equal(frameInForce(defaults()), 'marquee', 'it never throws for want of a context');
});

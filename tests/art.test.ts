import assert from 'node:assert/strict';
import test from 'node:test';
import { ART } from '../lib/art.ts';

const stages = ['stone', 'learning', 'getting-there', 'mastered', 'refresh'] as const;

test('every picture renders without holes in its markup', () => {
  const pictures = [
    ART.defs, ART.test(), ART.final(), ART.rest(), ART.heart(true), ART.heart(false), ART.star(), ART.train(),
    ...(['bouquet', 'blossom', 'daisy', 'pair', 'sprig'] as const).flatMap(name => [0, 1, 2, 3].map(n => ART.decor(name, n))),
    ...['a', 'b', 'c', 'd', 'e'].flatMap(id => stages.flatMap(state => [0, 1, 2, 3, 4, 5].map(tier => ART.stage(state, { id, tier, clears: 2 })))),
  ];
  for (const picture of pictures) assert.doesNotMatch(picture, /undefined|NaN/);
});

test('a chapter keeps the flower the mockup gives it', () => {
  assert.equal(ART.flowerFor('circadian'), 'blossom');
  assert.equal(ART.flowerFor('rem'), 'sunflower');
  assert.equal(ART.flowerFor('shift-work'), 'tulip');
});

test('the garden stops growing at three extra clears', () => {
  const tiers = (tier: number) => ART.stage('mastered', { tier }).split('class="tier"').length - 1;
  assert.deepEqual([0, 2, 9].map(tiers), [0, 2, 3]);
});

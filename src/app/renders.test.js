import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spriteFrame, SPRITE_FRAMES } from './renders.js';

test('a heading picks the nearest of the 16 sprite frames, all the way round', () => {
  assert.equal(SPRITE_FRAMES, 16);
  assert.equal(spriteFrame(0), 0); // north
  assert.equal(spriteFrame(90), 4); // east
  assert.equal(spriteFrame(180), 8); // south
  assert.equal(spriteFrame(270), 12); // west
  assert.equal(spriteFrame(11), 0);
  assert.equal(spriteFrame(12), 1);
  assert.equal(spriteFrame(355), 0, 'just west of north rounds back to north');
  assert.equal(spriteFrame(-90), 12, 'negative headings are west');
  assert.equal(spriteFrame(450), 4, 'more than a full turn wraps');
});

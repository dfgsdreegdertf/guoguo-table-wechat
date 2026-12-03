import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mealParts, mealShortcut, matchesMenuQuery} from '../public/menu-tools.js';

test('shortcuts use Beijing time and cross midnight', ()=>{
  const now = new Date('2026-12-03T15:35:00Z');
  assert.deepEqual(mealParts(now),['2026-12-03','23:35']);
  assert.deepEqual(mealShortcut('soon',now),['2026-12-04','00:35']);
  assert.deepEqual(mealShortcut('dinner',now),['2026-12-04','18:30']);
});

test('fixed slots choose today until the meal time passes', ()=>{
  assert.deepEqual(mealShortcut('lunch',new Date('2026-12-03T03:59:00Z')),['2026-12-03','12:00']);
  assert.deepEqual(mealShortcut('lunch',new Date('2026-12-03T04:00:00Z')),['2026-12-04','12:00']);
});

test('menu search supports multikeyword and common spelling variants', ()=>{
  assert.equal(matchesMenuQuery('混沌', '鲜肉馄饨'),true);
  assert.equal(matchesMenuQuery('  锅包  甜口 ', '锅包肉','东北菜','甜口推荐'),true);
  assert.equal(matchesMenuQuery('锅包 饮料', '锅包肉','东北菜'),false);
  assert.equal(matchesMenuQuery('ＢＢ', 'BBQ'),true);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {createHandler} = require('../cloudfunctions/guoguoTable/table');
const menu = require('../miniprogram/menu');
const clone = value => JSON.parse(JSON.stringify(value));
const event = (id, extra = {}) => ({currentTarget: {dataset: {id, ...extra}}});

async function verifyServer() {
  const records = new Map([['pair', {appid: 'app', ownerOpenid: 'chef', guestOpenid: 'guoguo', dishes: [], hidden: []}]]);
  let writes = 0;
  const table = {doc: id => ({get: async () => ({data: clone(records.get(id) || null)}),
    update: async ({data}) => {writes++; records.set(id, {...records.get(id), ...clone(data)});}}),
    where: () => ({orderBy: () => ({limit: () => ({get: async () => ({data: []})})})})};
  let transaction = Promise.resolve();
  const db = {collection: () => table, runTransaction: action => {
    const next = transaction.then(async () => ({result: await action(db)}));
    transaction = next.catch(() => {}); return next;
  }};
  const handle = createHandler(db, menu.catalog, menu.groups);
  const chef = {appid: 'app', openid: 'chef'}, guest = {appid: 'app', openid: 'guoguo'};
  const realNow = Date.now;
  let now = Date.parse('2026-11-30T08:00:00+08:00');
  Date.now = () => now;
  try {
    const open = (visitId, identity = guest) => handle({action: 'state', visitId}, identity);
    assert.equal((await open('guest-visit-00001', {...guest, openid: 'stranger'})).code, 'INVITE_REQUIRED');
    assert.equal((await open('guest-visit-00001', {...guest, appid: 'other'})).code, 'SETUP');
    assert.equal(writes, 0);
    assert.equal((await open('bad')).ok, false);
    const first = await open('guest-visit-00001');
    assert.equal(first.serverVersion, '1.5.0');
    assert.equal(first.activity.guest.visits.length, 1);
    assert.equal(first.activity.guest.visits[0].at, now);
    assert.equal(first.activity.owner.lastSeen, 0);
    assert.equal(writes, 1);
    now += 15000;
    await open('guest-visit-00001');
    assert.equal(writes, 1, '15-second polling must not write presence every time');
    now += 5000;
    await open('guest-visit-00002');
    assert.equal(records.get('pair').activity.guest.visits.length, 1, 'Quick returns merge');
    now += 15000;
    const second = await open('guest-visit-00003');
    assert.equal(second.activity.guest.visits.length, 2);
    now += 61000;
    const heartbeat = await open('guest-visit-00001');
    assert.equal(heartbeat.activity.guest.visits.length, 2, 'Retry an older visit token without a false entry');
    assert.equal(heartbeat.activity.guest.lastSeen, now);
    await Promise.all([open('chef-visit-00001', chef), open('guest-visit-00004')]);
    const both = await handle({action: 'state'}, chef);
    assert.equal(both.activity.owner.visits.length, 1);
    assert.equal(both.activity.guest.visits.length, 3);
    assert.equal(JSON.stringify(both).includes('guest-visit'), false, 'Private tokens are not returned');
    assert.equal(JSON.stringify(both).includes('Openid'), false);
    assert.equal(records.get('pair').ownerOpenid, 'chef');
    for (let i = 0; i < 60; i++) {
      now += 31000;
      await open('guest-visit-' + String(i + 100).padStart(5, '0'));
    }
    const capped = (await handle({action: 'state'}, guest)).activity.guest;
    assert.equal(capped.visits.length, 50);
    assert.equal(capped.visits[0].at, now);
    assert.ok(capped.visits.every((item, i, all) => !i || item.at < all[i - 1].at));
    const before = writes;
    now += 120000;
    const noToken = await handle({action: 'state'}, chef);
    assert.equal(writes, before, 'Read-only refresh without foreground token must not create activity');
    assert.equal(noToken.activity.owner.visits.length, 1);
    console.log('PASS: bound-account access, server time, both roles, repeat tokens, quick return merge, heartbeat throttle, parallel updates, 50-entry cap, no secret exposure, legacy state compatibility.');
  } finally {Date.now = realNow;}
}

async function verifyClient() {
  let page, stateCalls = [];
  const file = path.join(__dirname, '../miniprogram/pages/table/index.js');
  const activity = {owner: {lastSeen: 0, visits: []}, guest: {lastSeen: Date.now(), visits: [{at: Date.parse('2026-11-30T10:20:30+08:00')}]}};
  let state = {ok: true, serverVersion: '1.5.0', role: 'owner', dishes: [], hidden: [], orders: [], tasks: [], activity};
  const wx = {getStorageSync() {}, setStorageSync() {}, setClipboardData() {}, showToast() {},
    cloud: {callFunction: async ({data}) => {stateCalls.push(data); return {result: state};}}};
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {require: name => name === '../../config' ? {envId:'test-environment'} : createRequire(file)(name), console, wx,
    setTimeout: () => 1, clearTimeout() {}, Page: def => {page = def;}});
  page.data = clone(page.data); page.setData = patch => Object.assign(page.data, patch);
  page.onLoad();
  page.onShow(); await page.loading;
  assert.match(stateCalls.at(-1).visitId, /^[a-z0-9-]{12,48}$/);
  const firstId = stateCalls.at(-1).visitId;
  await page.refresh();
  assert.equal(stateCalls.at(-1).visitId, firstId);
  assert.equal(page.data.guestLastVisit, '2026-11-30 10:20:30');
  assert.equal(page.data.visitRows.length, 1);
  page.selectActivity(event('owner')); assert.equal(page.data.visitRows.length, 0);
  page.openActivity(); await page.loading;
  assert.equal(page.data.tab, 'together'); assert.equal(page.data.activityFilter, 'guest');
  page.onHide(); await page.refresh(); assert.equal(stateCalls.at(-1).visitId, undefined);
  page.onShow(); await page.loading;
  assert.notEqual(stateCalls.at(-1).visitId, firstId);
  page.onHide();
  // Returning while a previous refresh is in flight must still record the new entry.
  let release;
  wx.cloud.callFunction = ({data}) => {stateCalls.push(data); return new Promise(resolve => {release = () => resolve({result: state});});};
  const pending = page.refresh();
  page.onShow(); release(); await pending; await Promise.resolve();
  assert.ok(stateCalls.at(-1).visitId);
  release(); await page.loading; page.onHide();
  wx.cloud.callFunction = async ({data}) => {stateCalls.push(data); return {result: state};};
  state = {...state, serverVersion: '1.2.0', activity: undefined};
  await page.refresh();
  assert.equal(page.data.serverMismatch, true);
  assert.equal(page.data.activityReady, false);
  state = {...state, serverVersion: '1.5.0', activity}; await page.refresh();
  page.section(event('nearby'));
  assert.equal(page.data.filters.length, menu.localGuide.categories.length + 1);
  assert.equal(page.data.visible.length, 114);
  for (const category of menu.localGuide.categories) {
    page.selectGroup(event(category.id));
    assert.equal(page.data.visible.length, category.items.length, category.label);
  }
  page.selectGroup(event('breakfast'));
  const dish = page.data.visible.find(item => item.id === 'lh-beef-hulatang');
  assert.ok(dish.image); assert.ok(dish.imageNote.includes('参考'));
  page.changeQty(event(dish.id, {qty: 1}));
  assert.equal(page.data.cart[0].coriander, '不放香菜');
  page.searchMenu({detail: {value: '黄焖鸡'}});
  assert.ok(page.data.visible.some(item => item.id === 'lh-huangmen'));
  page.section(event('staple')); assert.ok(page.data.visible.length);
  assert.ok(page.data.groupLabels.every(label => !label.startsWith('龙湖外卖')), 'Virtual categories must not appear in custom dish editor');
  const ids = new Set(menu.catalog.map(item => item.id));
  for (const category of menu.localGuide.categories) {
    assert.equal(new Set(category.items).size, category.items.length);
    for (const id of category.items) assert.ok(ids.has(id), id);
  }
  for (const source of menu.localGuide.sources) assert.ok(source.url.startsWith('https://'));
  console.log('PASS: foreground visit lifecycle and refresh race, Beijing timestamps, role history filter, old backend notice, nine local categories, 114 choices, image labels, cart compatibility, no virtual editor categories.');
}
(async () => {await verifyServer(); await verifyClient();})().catch(err => {console.error(err); process.exitCode = 1;});

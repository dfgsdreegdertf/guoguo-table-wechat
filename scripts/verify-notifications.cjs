const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHandler} = require('../cloudfunctions/guoguoTable/table');
const {createNotifications} = require('../cloudfunctions/guoguoTable/notifications');
const menu = require('../miniprogram/menu');

async function main() {
  assert.equal(menu.catalog.length, 279);
  assert.equal(new Set(menu.catalog.map(item => item.id)).size, 279);
  assert.equal(menu.brands.length, 6);
  for (const brand of menu.brands) assert.equal(menu.catalog.filter(item => item.brand === brand).length, 5);
  for (const item of menu.catalog) {
    assert.ok(menu.groups[item.group]);
    assert.ok(fs.existsSync(path.join(__dirname, '../miniprogram', item.image)), item.id);
  }
  assert.deepEqual(require('../cloudfunctions/guoguoTable/menu.json'), {catalog: menu.catalog, groups: menu.groups});

  const records = new Map([['pair', {appid: 'test-app', ownerOpenid: 'chef', guestOpenid: 'guest', dishes: [], hidden: []}]]);
  const table = {
    doc: id => ({
      get: async () => ({data: records.get(id) ? structuredClone(records.get(id)) : null}),
      set: async ({data}) => records.set(id, structuredClone(data)),
      update: async ({data}) => records.set(id, {...records.get(id), ...structuredClone(data)})
    }),
    where: ({kind}) => ({orderBy: () => ({limit: () => ({get: async () => ({data: [...records.values()].filter(r => r.kind === kind)})})})})
  };
  const db = {collection: () => table, runTransaction: async action => ({result: await action(db)})};
  const settings = Object.fromEntries(['newOrder', 'newTask', 'orderDone', 'taskDone'].map(event => [event, {
    templateId: event, fields: {thing1: 'title', time3: 'time', thing4: 'status'}
  }]));
  const sent = [];
  const notifications = createNotifications(async message => { sent.push(message); return {errCode: 0}; }, settings);
  const handle = createHandler(db, menu.catalog, menu.groups, notifications);
  const guest = {appid: 'test-app', openid: 'guest'};
  const owner = {appid: 'test-app', openid: 'chef'};
  assert.deepEqual(Object.keys((await handle({action: 'state'}, owner)).subscriptions), ['newOrder', 'newTask']);
  assert.deepEqual(Object.keys((await handle({action: 'state'}, guest)).subscriptions), ['orderDone', 'taskDone']);
  assert.equal((await handle({action: 'state'}, {...guest, openid: 'stranger'})).code, 'INVITE_REQUIRED');
  const task = {action: 'task', requestId: 'task-request-0001', title: '帮我买一杯奶茶'};
  const created = await handle(task, guest);
  assert.equal(created.ok, true);
  assert.equal(created.notification, undefined);
  await handle(task, guest);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].touser, 'chef');
  assert.equal(sent[0].data.thing1.value, task.title);
  assert.match(sent[0].data.time3.value, /^\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/);
  assert.equal(sent[0].miniprogramState, 'trial');
  const done = {action: 'status', id: created.id, done: true};
  assert.equal((await handle(done, guest)).code, 'FORBIDDEN');
  assert.equal((await handle(done, owner)).ok, true);
  await handle(done, owner);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].templateId, 'taskDone');
  assert.equal(sent[1].touser, 'guest');

  const dish = menu.catalog.find(item => item.brand);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const order = {action: 'order', requestId: 'order-request-0001', date: tomorrow, time: '12:00', items: [{id: dish.id, qty: 1}]};
  const ordered = await handle(order, guest);
  assert.equal(ordered.ok, true);
  await handle(order, guest);
  assert.equal(sent.length, 3);
  assert.equal(sent[2].templateId, 'newOrder');
  assert.equal(records.get(ordered.id).items[0].name, `${dish.brand} · ${dish.name}`);
  await handle({action: 'status', id: ordered.id, done: true}, owner);
  assert.equal(sent[3].templateId, 'orderDone');
  assert.equal(sent[3].touser, 'guest');

  const empty = createNotifications(() => assert.fail('Unconfigured template must not send'));
  assert.deepEqual(empty.subscriptions('owner'), {});
  await empty.deliver({event: 'newTask', openid: 'chef'});
  const failing = createHandler(db, menu.catalog, menu.groups, createNotifications(async () => {
    throw Object.assign(new Error('No subscription quota'), {errCode: 43101});
  }, settings));
  const saved = await failing({...task, requestId: 'task-request-0002'}, guest);
  assert.equal(saved.ok, true);
  assert.ok(records.has(saved.id));
  console.log('PASS: 279 menu items, six brands, assets, cloud menu parity, recipient roles, duplicate requests, completion events, and save after send failure.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

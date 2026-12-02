const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {createHandler} = require('../cloudfunctions/guoguoTable/table');
const menu = require('../miniprogram/menu');
const clone = value => JSON.parse(JSON.stringify(value));

async function verifyServer() {
  const records = new Map([['pair', {appid: 'app', ownerOpenid: 'owner', guestOpenid: 'guest', dishes: [], hidden: []}]]);
  const collection = {doc: id => ({
    get: async () => ({data: records.has(id) ? clone(records.get(id)) : null}),
    set: async ({data}) => records.set(id, clone(data)),
    update: async ({data}) => records.set(id, {...records.get(id), ...clone(data)})
  })};
  const db = {collection: () => collection, runTransaction: async action => ({result: await action(db)})};
  const handle = createHandler(db, menu.catalog, menu.groups);
  const owner = {appid: 'app', openid: 'owner'}, guest = {appid: 'app', openid: 'guest'};
  const custom = {action: 'addDish', requestId: 'custom-create-001', name: '招牌奶茶', group: 'milk-tea', brand: '果果茶铺', sweet: true};
  assert.equal((await handle(custom, guest)).code, 'FORBIDDEN');
  const added = await handle(custom, owner);
  assert.equal(added.ok, true);
  await handle(custom, owner);
  assert.equal(records.get('pair').dishes.length, 1);
  const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const order = {action: 'order', requestId: 'order-before-edit', date: day, time: '12:00', items: [{id: added.id, qty: 1, sugar: '半糖', ice: '少冰'}]};
  const placed = await handle(order, guest);
  assert.equal(placed.ok, true);
  const edit = {...custom, action: 'editDish', id: added.id, requestId: 'custom-edit-0001', name: '红茶拿铁'};
  assert.equal((await handle(edit, guest)).code, 'FORBIDDEN');
  assert.equal((await handle(edit, owner)).ok, true);
  assert.equal(records.get('pair').dishes[0].name, '红茶拿铁');
  assert.equal(records.get(placed.id).items[0].name, '果果茶铺 · 招牌奶茶');
  assert.equal((await handle({...edit, id: 'rice'}, owner)).ok, false);
  assert.equal((await handle({...edit, image: 'http://example.com/a.jpg'}, owner)).ok, false);
  assert.equal((await handle({...order, requestId: 'duplicate-items-1', items: [order.items[0], order.items[0]]}, guest)).ok, false);
  await handle({action: 'visibility', id: added.id, hidden: true}, owner);
  assert.equal((await handle({...order, requestId: 'hidden-order-001'}, guest)).code, 'MENU_CHANGED');
  await handle({action: 'visibility', id: added.id, hidden: false}, owner);
  assert.equal((await handle({...order, requestId: 'restored-order-1'}, guest)).ok, true);
  await handle({action: 'status', id: placed.id, done: true}, owner);
  assert.ok(records.get(placed.id).completedAt);
  await handle({action: 'status', id: placed.id, done: false}, owner);
  assert.equal(records.get(placed.id).completedAt, null);
  const taskInput = {action: 'task', requestId: 'timed-task-0001', title: '取快递', note: '晚饭前取回来', date: day, time: '18:00'};
  const task = await handle(taskInput, guest);
  assert.equal(task.ok, true);
  assert.equal(records.get(task.id).note, taskInput.note);
  assert.equal(records.get(task.id).date, day);
  assert.equal((await handle({...taskInput, requestId: 'bad-task-date-01', date: '2000-01-01'}, guest)).ok, false);
  assert.equal((await handle({...taskInput, requestId: 'bad-task-date-02', date: '', time: '18:00'}, guest)).ok, false);
  assert.equal((await handle({action: 'accept', id: task.id}, guest)).code, 'FORBIDDEN');
  assert.equal((await handle({action: 'accept', id: task.id}, owner)).ok, true);
  const acceptedAt = records.get(task.id).acceptedAt;
  assert.ok(acceptedAt);
  assert.equal(records.get(task.id).done, false);
  await handle({action: 'accept', id: task.id}, owner);
  assert.equal(records.get(task.id).acceptedAt, acceptedAt);
  await handle({action: 'status', id: task.id, done: true}, owner);
  assert.equal((await handle({action: 'accept', id: task.id}, owner)).ok, false);
  await handle({action: 'status', id: task.id, done: false}, owner);
  assert.equal(records.get(task.id).acceptedAt, null);
  console.log('PASS: optional task deadline, invalid deadline rejection, owner-only accept, repeat accept, completed task guard, reset progress.');
  console.log('PASS: custom editing permissions, idempotent add, history preservation, hidden items, duplicate items, completion time.');
}

async function verifyClient() {
  const file = path.join(__dirname, '../miniprogram/pages/table/index.js');
  const storage = new Map([['guoguo-draft', [null, {id: 'rice', qty: -5}, {id: 'missing', qty: 1}]]]);
  const toasts = [], calls = [];
  let modalConfirm = true, page;
  const wx = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, clone(value)),
    showToast: data => toasts.push(data.title), showModal: async () => ({confirm: modalConfirm}),
    cloud: {callFunction: async ({data}) => {
      calls.push(data);
      return {result: {ok: true, role: 'owner', dishes: [{id: 'custom-demo', name: '水果奶茶', group: 'milk-tea', brand: '果果茶铺', description: '', spice: '不辣'}], hidden: [], orders: [], tasks: []}};
    }}
  };
  const timers = new Map();
  let timerId = 0;
  const tick = async () => {
    assert.equal(timers.size, 1);
    const [id, timer] = [...timers][0];
    timers.delete(id);
    await timer.callback();
    return timer.delay;
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {require: name => name === '../../config' ? {envId:'test-environment'} : createRequire(file)(name), wx, console,
    setTimeout: (callback, delay) => {const id = ++timerId; timers.set(id, {callback, delay}); return id;},
    clearTimeout: id => timers.delete(id), Page: definition => {page = definition;}});
  page.data = clone(page.data);
  page.setData = (patch, callback) => {
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      let target = page.data;
      for (const part of parts.slice(0, -1)) target = target[part] ||= {};
      target[parts.at(-1)] = value;
    }
    if (callback) callback();
  };
  const event = (id, extra = {}) => ({currentTarget: {dataset: {id, ...extra}}});
  page.onLoad();
  await page.refresh();
  assert.equal(page.data.cart.length, 1);
  assert.equal(page.data.cart[0].qty, 1);
  page.searchMenu({detail: {value: '蜜雪冰城'}});
  assert.equal(page.data.section, 'staple');
  assert.equal(page.data.visible.length, 5, 'Search must cover the whole catalog');
  page.section(event('treat'));
  page.selectBrand(event('', {index: page.data.brandLabels.indexOf('果果茶铺')}));
  assert.equal(page.data.visible.length, 1);
  page.changeQty(event('custom-demo', {qty: 1}));
  assert.equal(page.data.quantities['custom-demo'], 1);
  page.changeQty(event('custom-demo', {qty: -1}));
  assert.equal(page.data.quantities['custom-demo'], undefined);
  page.setData({orders: [
    {_id: 'o-later', done: false, date: '2099-01-01', time: '19:00'},
    {_id: 'o-earlier', done: false, date: '2099-01-01', time: '12:00'},
    {_id: 'o-complete', done: true, date: '2099-01-01', time: '10:00'}
  ], tasks: [{done: false, created: 2}, {done: true, created: 1}]});
  page.filterKitchen();
  assert.equal(page.data.pendingOrders, 2);
  assert.equal(page.data.pendingTasks, 1);
  assert.equal(page.data.kitchenOrders[0]._id, 'o-earlier');
  page.selectKitchenFilter(event('done'));
  assert.equal(page.data.kitchenOrders.length, 1);
  assert.equal(page.data.kitchenOrders[0]._id, 'o-complete');
  const reorder = {_id: 'again', note: '谢谢主厨', items: [
    {id: 'custom-demo', name: '旧名称', qty: 2, options: '三分糖 · 少冰'},
    {id: 'rice', qty: 1, options: '少放香菜 · 微辣'}, {id: 'removed', qty: 1}
  ]};
  page.setData({orders: [reorder]});
  await page.reorder(event('again'));
  assert.equal(page.data.cart.length, 2);
  assert.equal(page.data.cart[0].sugar, '三分糖');
  assert.equal(page.data.cart[0].ice, '少冰');
  assert.equal(page.data.cart[0].name, '果果茶铺 · 水果奶茶');
  assert.equal(page.data.cart[1].coriander, '少放香菜');
  assert.equal(page.data.cart[1].spice, '微辣');
  assert.equal(page.data.note, '谢谢主厨');
  assert.ok(toasts.at(-1).includes('下架'));
  modalConfirm = false;
  await page.clearCart();
  assert.equal(page.data.portions, 3);
  modalConfirm = true;
  await page.clearCart();
  assert.equal(page.data.portions, 0);
  page.handleInput({currentTarget: {dataset: {field: 'note'}}, detail: {value: '不放葱'}});
  assert.equal(storage.get('guoguo-checkout').note, '不放葱');
  page.openDishEditor(event('custom-demo'));
  assert.equal(page.data.editingId, 'custom-demo');
  assert.equal(page.data.formDepartment, 'treat');
  page.data.newDish.name = '新的奶茶';
  page.save = async (action, data, finished) => { calls.push({action, ...data}); finished(); };
  page.addDish();
  assert.equal(calls.at(-1).action, 'editDish');
  assert.equal(calls.at(-1).id, 'custom-demo');
  assert.equal(page.data.showDishEditor, false);
  page.taskPreset(event('帮我取快递'));
  assert.equal(page.data.taskText, '帮我取快递');
  page.toggleTaskTime({detail: {value: true}});
  page.setData({taskDate: '2000-01-01', taskTime: '12:00'});
  const before = calls.length;
  page.sendTask();
  assert.equal(calls.length, before);
  assert.ok(toasts.at(-1).includes('未来'));
  page.setData({taskDate: '2099-01-01', taskNote: '在门口等我'});
  page.sendTask();
  assert.equal(calls.at(-1).date, '2099-01-01');
  assert.equal(calls.at(-1).note, '在门口等我');
  assert.equal(page.data.taskTimed, false);
  assert.equal(page.data.taskText, '');
  page.setData({taskText: '未提交的任务', taskNote: '保留备注', note: '保留点餐留言'});
  page.onShow();
  await page.loading;
  let requests = calls.length;
  assert.equal(await tick(), 15000);
  assert.equal(calls.length, requests + 1);
  assert.equal(page.data.taskText, '未提交的任务');
  assert.equal(page.data.taskNote, '保留备注');
  assert.equal(page.data.note, '保留点餐留言');
  requests = calls.length;
  page.setData({busy: true});
  await tick();
  assert.equal(calls.length, requests);
  page.setData({busy: false, showDishEditor: true});
  await tick();
  assert.equal(calls.length, requests);
  page.setData({showDishEditor: false});
  page.syncFailures = 3;
  page.scheduleAutoSync();
  assert.equal([...timers.values()][0].delay, 60000);
  await tick();
  assert.equal([...timers.values()][0].delay, 15000);
  page.onHide();
  assert.equal(timers.size, 0);
  page.onShow();
  await page.loading;
  page.scheduleAutoSync();
  assert.equal(timers.size, 1, 'Repeated scheduling must not accumulate timers');
  page.onUnload();
  assert.equal(timers.size, 0);
  page.scheduleAutoSync();
  assert.equal(timers.size, 0, 'An in-flight request must not restart polling after unload');
  console.log('PASS: visible-page auto sync, form preservation, busy/editor pause, failure backoff, hide/unload cleanup, single timer.');
  const markup = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/table/index.wxml'), 'utf8');
  for (const match of markup.matchAll(/(?:bind|catch)(?:tap|input|change|error)="(\w+)"/g)) assert.equal(typeof page[match[1]], 'function', match[1]);
  console.log('PASS: global search, custom brand filter, quantities, kitchen sorting, reorder options, clear confirmation, saved notes, editor and WXML handlers.');
}
(async () => {await verifyServer(); await verifyClient();})().catch(error => {console.error(error); process.exitCode = 1;});

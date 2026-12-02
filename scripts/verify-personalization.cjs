const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const clone = value => JSON.parse(JSON.stringify(value));
const file = path.join(__dirname, '../miniprogram/pages/table/index.js');
const event = (id, rest = {}) => ({currentTarget: {dataset: {id, ...rest}}});
const input = (field, value) => ({currentTarget: {dataset: {field}}, detail: {value}});
const fixedNow = Date.parse('2099-01-01T23:45:00+08:00');
class Clock extends Date { static now() { return fixedNow; } }

function harness(role = 'owner', storage = new Map()) {
  let page;
  const trace = [], requests = [];
  const subscriptions = role === 'owner'
    ? {newOrder: 'new-order', newTask: 'new-task'} : {orderDone: 'order-done', taskDone: 'task-done'};
  const state = {ok: true, role, serverVersion: '1.5.0', dishes: [], hidden: [], orders: [], tasks: [], subscriptions};
  const wx = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, clone(value)),
    showToast() {}, showModal: async () => ({confirm: true}),
    requestSubscribeMessage: args => {
      requests.push(args.tmplIds); trace.push('subscribe');
      args.success(Object.fromEntries(args.tmplIds.map(id => [id, 'accept'])));
    },
    cloud: {callFunction: async ({data}) => { trace.push(data.action); return {result: data.action === 'state' ? state : {ok: true}}; }}
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {require: name => name === '../../config' ? {envId:'test-environment'} : createRequire(file)(name), wx, console, Date: Clock,
    setTimeout: () => 1, clearTimeout() {}, Page: value => {page = value;}});
  page.data = clone(page.data);
  page.setData = values => Object.assign(page.data, values);
  page.onLoad();
  return {page, storage, wx, trace, requests};
}

async function main() {
  const h = harness();
  const {page, requests, trace, storage, wx} = h;
  page.onShow(); await page.loading; page.onHide();
  assert.equal(requests.length, 0, 'Opening, refreshing and auto sync must not request subscription');
  assert.equal(page.data.serverMismatch, false, 'Frontend and server versions must be compatible');
  const saved = page.save('accept', {id: 'task-1'});
  assert.equal(trace.at(-1), 'subscribe', 'Subscription API must be called synchronously from the tap');
  await saved;
  assert.deepEqual(clone(requests.at(-1)), ['new-order', 'new-task']);
  assert.ok(page.data.reminderStatus.includes('本次已获'));
  await page.save('status', {id: 'task-1', done: true});
  assert.equal(requests.length, 2);
  await page.save('status', {id: 'task-1', done: false});
  await page.save('visibility', {id: 'rice', hidden: true});
  assert.equal(requests.length, 2, 'Restore/menu edits must not request subscriptions');
  page.toggleReminders({detail: {value: false}});
  await page.save('accept', {id: 'task-2'});
  assert.equal(requests.length, 2);
  assert.equal(harness('owner', storage).page.data.autoReminders, false);
  page.toggleReminders({detail: {value: true}});
  wx.requestSubscribeMessage = args => args.success({});
  await page.save('accept', {id: 'task-3'});
  assert.ok(trace.includes('accept'));
  assert.ok(page.data.reminderStatus.includes('未允许'));
  wx.requestSubscribeMessage = () => { throw new Error('Unsupported runtime'); };
  let successful = false;
  await page.save('accept', {id: 'task-4'}, () => {successful = true;});
  assert.equal(successful, true, 'Subscription failure must not prevent saving');
  assert.equal(page.data.busy, false);
  assert.equal(page.data.subscribing, false);
  assert.ok(page.data.reminderStatus.includes('未成功'));
  wx.requestSubscribeMessage = args => args.success({[args.tmplIds[0]]: 'accept'});
  await page.subscribeKitchen();
  assert.ok(page.data.reminderStatus.includes('部分'));
  page.setData({subscriptions: {newOrder: 'same', newTask: 'same'}});
  let ids;
  wx.requestSubscribeMessage = args => {ids = args.tmplIds; args.fail({});};
  await page.subscribeKitchen();
  assert.equal(ids.length, 1, 'Shared template IDs must be deduplicated');
  page.setData({subscriptions: {}});
  await page.save('accept', {id: 'task-5'});
  assert.equal(ids.length, 1);

  const guest = harness('guest');
  await guest.page.refresh();
  await guest.page.save('task', {title: '带杯奶茶'});
  assert.deepEqual(clone(guest.requests.at(-1)), ['task-done']);
  await guest.page.save('order', {items: []});
  assert.deepEqual(clone(guest.requests.at(-1)), ['order-done']);
  guest.page.setData({subscriptions: {taskDone: 'task-done'}});
  const count = guest.requests.length;
  await guest.page.save('order', {items: []});
  assert.equal(guest.requests.length, count, 'Missing order template must not use an unrelated task template');
  console.log('PASS: tap-triggered subscription, role/operation routing, opt-out persistence, refusal/failure tolerance, partial consent, template deduplication, missing templates.');

  page.changeQty(event('rice', {qty: 1}));
  page.changeOption({...event('rice', {key: 'coriander'}), detail: {value: 1}});
  page.changeOption({...event('rice', {key: 'spice'}), detail: {value: 2}});
  page.changeQty(event('rice', {qty: -1}));
  page.changeQty(event('rice', {qty: 1}));
  assert.equal(page.data.cart[0].coriander, '少放香菜');
  assert.equal(page.data.cart[0].spice, '中辣');
  const second = page.available.find(d => d.id !== 'rice' && require('../miniprogram/menu').groups[d.group].taste === 'food');
  page.changeQty(event(second.id, {qty: 1}));
  assert.equal(page.data.cart[1].coriander, '不放香菜', 'Taste must not leak across dishes');
  await page.clearCart();
  const reloaded = harness('owner', storage).page;
  await reloaded.refresh(); reloaded.changeQty(event('rice', {qty: 1}));
  assert.equal(reloaded.data.cart[0].coriander, '少放香菜');
  assert.equal(reloaded.data.cart[0].qty, 1, 'Remember taste, not old quantity');
  reloaded.setData({orders: [{_id: 'old-order', items: [{id: 'rice', qty: 1, options: '正常放香菜 · 不辣'}]}]});
  await reloaded.reorder(event('old-order'));
  assert.equal(reloaded.data.cart[0].coriander, '正常放香菜', 'Historical reorder keeps historical taste');
  page.quickMealTime(event('30'));
  assert.equal(page.data.date, '2099-01-02'); assert.equal(page.data.time, '00:15');
  page.quickMealTime(event('60'));
  assert.equal(page.data.time, '00:45');
  assert.equal(storage.get('guoguo-checkout').time, '00:45');
  page.taskPreset(event('帮我取快递'));
  page.handleInput(input('taskNote', '放到门口'));
  page.toggleTaskTime({detail: {value: true}});
  page.handleInput(input('taskDate', '2099-01-02'));
  page.handleInput(input('taskTime', '09:00'));
  const draftPage = harness('owner', storage).page;
  assert.equal(draftPage.data.taskText, '帮我取快递');
  assert.equal(draftPage.data.taskNote, '放到门口');
  assert.equal(draftPage.data.taskTime, '09:00');
  assert.equal(draftPage.data.taskTimed, true);
  await draftPage.refresh();
  draftPage.sendTask();
  for (let i = 0; i < 20 && draftPage.data.busy; i++) await Promise.resolve();
  assert.equal(draftPage.data.busy, false);
  assert.equal(storage.get('guoguo-task-draft').taskText, '');
  const failed = harness('guest', new Map([['guoguo-task-draft', {taskText: '保留我的任务', taskNote: '失败也保留'}]]));
  await failed.page.refresh();
  failed.wx.cloud.callFunction = async () => {throw new Error('offline');};
  failed.page.sendTask();
  for (let i = 0; i < 20 && failed.page.data.busy; i++) await Promise.resolve();
  assert.equal(failed.storage.get('guoguo-task-draft').taskText, '保留我的任务');
  console.log('PASS: separate dish tastes across reload/clear/reorder, midnight quick meal time, task draft reload, clear on success, retain on failure.');
}
main().catch(error => {console.error(error); process.exitCode = 1;});

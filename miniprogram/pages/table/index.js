const {departments, groups, catalog, brands, localGuide} = require('../../menu');
const {envId} = require('../../config');
const extras = require('./extras');
const options = {
  coriander: ['不放香菜', '少放香菜', '正常放香菜'],
  spice: ['不辣', '微辣', '中辣', '很辣'],
  sugar: ['无糖', '三分糖', '半糖', '正常糖'],
  ice: ['去冰', '少冰', '正常冰', '热饮']
};
const groupChoices = departments.flatMap(section =>
  section.groups.map(([id, name]) => ({id, label: section.label + ' / ' + name}))
);
const choose = e => e.currentTarget.dataset.id;
const notify = title => wx.showToast({title, icon: 'none'});
const shanghaiTime = date => new Date(date + 8 * 3600000).toISOString();
const blankDish = () => ({name: '', group: '', image: '', description: '', sweet: false, brand: '', spice: '不辣', portion:'', ingredients:''});
const draftKey = 'guoguo-draft';
const checkoutKey = 'guoguo-checkout';
const favoritesKey = 'guoguo-favorites';
const tasteKey = 'guoguo-tastes';
const taskDraftKey = 'guoguo-task-draft';
const reminderKey = 'guoguo-auto-reminders';
const compatibleServerVersion = '1.5.0';
const browseDepartments = [...departments, {id: 'nearby', label: '龙湖外卖', groups: localGuide.categories.map(item => [item.id, item.label])}];
const timestampLabel = value => value ? shanghaiTime(value).slice(0, 19).replace('T', ' ') : '还没有记录';
const manageStates = ['在售', '已下架', '全部'];
const brandLabels = ['全部品牌', ...brands];
const fallback = {
  rice:'🍚', noodle:'🍜', 'rice-noodle':'🍜', bun:'🥟', porridge:'🥣',
  mala:'🥘', drink:'🥤', dessert:'🍨', food:'🍽️'
};

async function call(action, data = {}) {
  const {result} = await wx.cloud.callFunction({name: 'guoguoTable', data: {action, ...data}});
  if (!result || !result.ok) {
    const error = new Error(result && result.message || '暂时连不上小餐桌');
    error.code = result && result.code;
    throw error;
  }
  return result;
}

function subscribe(ids) {
  return new Promise(resolve => {
    if (!wx.requestSubscribeMessage || !ids.length) return resolve('unavailable');
    try {
      wx.requestSubscribeMessage({
        tmplIds: ids,
        success: result => {
          const accepted = ids.filter(id => result[id] === 'accept').length;
          resolve(accepted === ids.length ? 'accepted' : accepted ? 'partial' : 'rejected');
        },
        fail: () => resolve('failed')
      });
    } catch (_) { resolve('failed'); }
  });
}

function readStorage(key) {
  const data = wx.getStorageSync(key);
  return Array.isArray(data) ? data : [];
}
function presentOrder(order) {
  return {...order, dateTime: order.date + ' ' + order.time, status: order.cancelledAt ? '已撤回' : order.pendingChange ? '变更待确认' : order.done ? '已完成' : order.acceptedAt ? '正在处理' : '等待接单',
    completedLabel: order.completedAt ? shanghaiTime(order.completedAt).slice(0, 16).replace('T', ' ') : ''};
}
function cartItem(dish, source = {}) {
  const taste = groups[dish.group].taste;
  const item = {id: dish.id, name: dish.brand ? `${dish.brand} · ${dish.name}` : dish.name,
    qty: Math.min(20, Math.max(1, Number.isInteger(source.qty) ? source.qty : 1)), taste};
  const defaults = {coriander: '不放香菜', spice: dish.spice || '不辣', sugar: '半糖', ice: '正常冰'};
  const keys = taste === 'food' ? ['coriander', 'spice'] : taste === 'drink' ? ['sugar', 'ice'] : [];
  for (const key of keys) {
    const old = source[key] || (typeof source.options === 'string' && options[key].find(value => source.options.split(' · ').includes(value)));
    item[key] = options[key].includes(old) ? old : defaults[key];
    item[key + 'Index'] = options[key].indexOf(item[key]);
  }
  return item;
}

Page({
  data: {
    ...extras.data,
    version: '1.5.0', lastSync: '', serverMismatch: false,
    activityCards: [], visitRows: [], activityFilter: 'guest', activityReady: false, guestLastVisit: '还没有记录',
    localGuide, showLocalSources: false,
    autoReminders: true, subscribing: false, reminderStatus: '',
    ready: false, busy: false, refreshing: false, role: '', setup: false, error: '', invite: '',
    tab: 'home', departments: browseDepartments, section: 'staple', group: '', filters: [], visible: [],
    showSweet: false, showFavorites: false, favorites: [], photoErrors: {},
    brandLabels, brandIndex: 0, menuSearch: '', subscriptions: {},
    cart: [], portions: 0, quantities: {}, date: '', time: '', today: '', note: '', options,
    taskText: '', tasks: [], orders: [],
    taskNote: '', taskTimed: false, taskDate: '', taskTime: '',
    taskPresets: ['帮我带杯奶茶', '帮我取快递', '陪我散步', '提醒我喝水'],
    kitchenFilter: 'pending', kitchenOrders: [], kitchenTasks: [], pendingOrders: 0, pendingTasks: 0,
    showDishEditor: false, editingId: '', formTaste: '', formDepartment: '', formGroupIndex: 0, formSpiceIndex: 0,
    groupLabels: groupChoices.map(item => item.label), groupLabel: '', newDish: blankDish(),
    manageStates, manageState: 0, manageSearch: '', managed: []
  },
  onLoad() {
    this.stock = catalog;
    this.available = [];
    this.hidden = new Set();
    this.requestIds = {};
    const today = shanghaiTime(Date.now());
    const later = shanghaiTime(Date.now() + 3600000);
    const checkout = wx.getStorageSync(checkoutKey) || {};
    const taskDraft = wx.getStorageSync(taskDraftKey) || {};
    const validDue = new Date(`${checkout.date}T${checkout.time}:00+08:00`).getTime() > Date.now();
    this.setData({
      today: today.slice(0, 10),
      date: validDue ? checkout.date : later.slice(0, 10), time: validDue ? checkout.time : later.slice(11, 16),
      taskDate: typeof taskDraft.taskDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(taskDraft.taskDate) ? taskDraft.taskDate : later.slice(0, 10),
      taskTime: typeof taskDraft.taskTime === 'string' && /^\d{2}:\d{2}$/.test(taskDraft.taskTime) ? taskDraft.taskTime : later.slice(11, 16),
      taskText: typeof taskDraft.taskText === 'string' ? taskDraft.taskText.slice(0, 100) : '',
      taskNote: typeof taskDraft.taskNote === 'string' ? taskDraft.taskNote.slice(0, 300) : '',
      taskTimed: taskDraft.taskTimed === true,
      autoReminders: wx.getStorageSync(reminderKey) !== false,
      note: typeof checkout.note === 'string' ? checkout.note : '',
      cart: readStorage(draftKey), favorites: readStorage(favoritesKey)
    });
    this.initExtras();
  },
  onShow() {
    this.pageVisible = true;
    this.visitId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2).padEnd(10, '0');
    this.setData({today: shanghaiTime(Date.now()).slice(0, 10)});
    if (typeof getApp === 'function') {
      const global = getApp().globalData;
      this.setData({updateReady:!!global.updateReady,updateFailed:!!global.updateFailed});
      global.onUpdateStatus = patch => this.setData(patch);
    }
    this.refresh().then(() => {
      if (this.pageVisible && this.sentVisitId !== this.visitId) this.refresh();
    });
    this.scheduleAutoSync();
  },
  onHide() {
    this.stopAutoSync();
  },
  onUnload() {
    this.stopAutoSync();
    if (typeof getApp === 'function') getApp().globalData.onUpdateStatus = null;
  },
  stopAutoSync() {
    this.pageVisible = false;
    clearTimeout(this.syncTimer);
    this.syncTimer = null;
  },
  scheduleAutoSync() {
    clearTimeout(this.syncTimer);
    if (!this.pageVisible) return;
    const delay = Math.min(60000, 15000 * Math.pow(2, Math.min(this.syncFailures || 0, 2)));
    this.syncTimer = setTimeout(async () => {
      this.syncTimer = null;
      try {
        if (this.pageVisible && this.data.role && !this.data.busy && !this.data.backupBusy && !this.data.showDishEditor && !this.loading) {
          await this.refresh({silent: true});
        }
      } finally {
        this.scheduleAutoSync();
      }
    }, delay);
  },
  refresh(options = {}) {
    if (!this.loading) {
      if (!options.silent) this.setData({refreshing: true});
      this.loading = this.fetchState().finally(() => { this.loading = null; this.setData({refreshing: false}); });
    }
    return this.loading;
  },
  async fetchState() {
    if (!envId || !wx.cloud) {
      this.setData({ready: true, setup: true, error: '小餐桌正在等管理员完成配置'});
      return;
    }
    try {
      const visitId = this.pageVisible ? this.visitId : '';
      const result = await call('state', visitId ? {visitId} : {});
      if (visitId) this.sentVisitId = visitId;
      this.syncFailures = 0;
      this.stock = [...catalog, ...result.dishes].map(dish => ({...dish,...(result.dishDetails || {})[dish.id]}));
      this.hidden = new Set(result.hidden);
      this.available = this.stock.filter(dish => !this.hidden.has(dish.id));
      const labels = ['全部品牌', ...new Set([...brands, ...this.available.filter(dish => groups[dish.group].department === 'treat').map(dish => dish.brand).filter(Boolean)])];
      const selectedBrand = this.data.brandLabels[this.data.brandIndex];
      this.setData({
        role: result.role, ready: true, error: '', setup: false, subscriptions: result.subscriptions || {},
        lastSync: shanghaiTime(Date.now()).slice(11, 19), serverMismatch: result.serverVersion !== compatibleServerVersion,
        brandLabels: labels, brandIndex: Math.max(0, labels.indexOf(selectedBrand)),
        orders: result.orders.map(presentOrder), tasks: result.tasks.map(task => ({...task,
          status: task.cancelledAt ? '已撤回' : task.pendingChange ? '变更待确认' : task.done ? '已完成' : task.acceptedAt ? '处理中' : '等待接单',
          overdue: !task.done && !task.cancelledAt && task.date && task.time && new Date(`${task.date}T${task.time}:00+08:00`).getTime() < Date.now(),
          createdLabel: task.created ? shanghaiTime(task.created).slice(0, 16).replace('T', ' ') : '',
          completedLabel: task.completedAt ? shanghaiTime(task.completedAt).slice(0, 16).replace('T', ' ') : ''}))
      });
      this.activity = result.activity || {};
      this.presentActivity();
      const stock = new Map(this.available.map(dish => [dish.id, dish]));
      const restored = new Map();
      for (const item of this.data.cart) {
        if (item && stock.has(item.id) && !restored.has(item.id)) restored.set(item.id, cartItem(stock.get(item.id), item));
      }
      this.updateCart([...restored.values()].slice(0, 30));
      this.filterKitchen();
      this.filterMenu();
      this.refreshHome();
      if (result.role === 'owner') this.filterManagement();
    } catch (err) {
      this.syncFailures = (this.syncFailures || 0) + 1;
      const clear = ['INVITE_REQUIRED', 'FORBIDDEN', 'SETUP'].includes(err.code);
      const setup = err.code === 'SETUP';
      if (!clear) {
        console.error('[小餐桌] 读取云端状态失败', err.errCode ?? err.code, err.errMsg || err.message);
      }
      this.setData({
        ready: true, setup, role: clear ? '' : this.data.role,
        error: err.code === 'INVITE_REQUIRED' ? '' : (err.message || '暂时连不上小餐桌')
      });
    }
  },
  handleInput(e) {
    if (this.data.busy) return;
    this.setData({[e.currentTarget.dataset.field]: e.detail.value});
    if (['date', 'time', 'note','shop'].includes(e.currentTarget.dataset.field)) this.storeCheckout();
    if (['taskText', 'taskNote', 'taskDate', 'taskTime'].includes(e.currentTarget.dataset.field)) this.storeTaskDraft();
  },
  storeCheckout() {
    const {date, time, note, fulfillment, shop} = this.data;
    wx.setStorageSync(checkoutKey, {date, time, note, fulfillment, shop});
  },
  storeTaskDraft() {
    const {taskText, taskNote, taskTimed, taskDate, taskTime} = this.data;
    wx.setStorageSync(taskDraftKey, {taskText, taskNote, taskTimed, taskDate, taskTime});
  },
  quickMealTime(e) {
    if (this.data.busy) return;
    const minutes = Number(choose(e));
    if (![30, 60].includes(minutes)) return;
    const later = shanghaiTime(Date.now() + minutes * 60000);
    this.setData({date: later.slice(0, 10), time: later.slice(11, 16)});
    this.storeCheckout();
  },
  async join() {
    const code = this.data.invite.trim();
    if (!code || this.data.busy) return;
    this.setData({busy: true});
    try {
      await call('join', {code});
      this.setData({invite: ''});
      await this.loading;
      await this.refresh();
    } catch (err) {
      notify(err.message || '绑定失败');
    } finally {
      this.setData({busy: false});
    }
  },
  tab(e) {
    const tab = choose(e);
    if (['kitchen','management'].includes(tab) && this.data.role !== 'owner') return;
    this.setData({tab});
    if (['kitchen', 'tasks', 'cart', 'together'].includes(tab)) this.refresh();
  },
  openActivity() {
    this.setData({tab: 'together', activityFilter: 'guest'});
    this.presentActivity();
    this.refresh();
  },
  selectActivity(e) {
    const role = choose(e);
    if (!['owner', 'guest'].includes(role)) return;
    this.setData({activityFilter: role});
    this.presentActivity();
  },
  presentActivity() {
    const activity = this.activity || {};
    const activityCards = ['guest', 'owner'].map(role => {
      const entry = activity[role] || {};
      const visits = Array.isArray(entry.visits) ? entry.visits : [];
      return {role, name: role === 'guest' ? '果果' : '主厨',
        lastVisit: timestampLabel(visits[0]?.at), lastActive: timestampLabel(entry.lastSeen),
        recent: entry.lastSeen > 0 && Date.now() - entry.lastSeen < 90000};
    });
    const selected = activity[this.data.activityFilter] || {};
    this.setData({activityReady: !!activity.owner || !!activity.guest, activityCards,
      guestLastVisit: activityCards[0].lastVisit,
      visitRows: (selected.visits || []).map((entry, index) => ({key: entry.at + '-' + index, label: timestampLabel(entry.at)}))});
  },
  toggleLocalSources() {
    this.setData({showLocalSources: !this.data.showLocalSources});
  },
  copyLocalSource(e) {
    const source = localGuide.sources.find(item => item.id === choose(e));
    if (source) wx.setClipboardData({data: source.url});
  },
  section(e) {
    this.setData({section: choose(e), group: '', brandIndex: 0, menuSearch: '', showSweet: false, showFavorites: false});
    this.filterMenu();
    this.refreshHome();
  },
  selectGroup(e) {
    this.setData({group: choose(e), menuSearch: '', showSweet: false, showFavorites: false});
    this.filterMenu();
  },
  selectBrand(e) {
    this.setData({brandIndex: Number(e.currentTarget.dataset.index), group: '', menuSearch: '', showSweet: false, showFavorites: false});
    this.filterMenu();
  },
  searchMenu(e) {
    this.setData({menuSearch: e.detail.value});
    this.filterMenu();
  },
  clearSearch() {
    this.setData({menuSearch: ''});
    this.filterMenu();
  },
  quick(e) {
    const sweet = choose(e) === 'sweet';
    this.setData({
      menuSearch: '',
      showSweet: sweet && !this.data.showSweet,
      showFavorites: !sweet && !this.data.showFavorites
    });
    this.filterMenu();
  },
  favorite(e) {
    const id = choose(e);
    const favorites = new Set(this.data.favorites);
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    const saved = [...favorites];
    wx.setStorageSync(favoritesKey, saved);
    this.setData({favorites: saved});
    this.filterMenu();
    this.refreshHome();
  },
  tile(dish) {
    const category = groups[dish.group];
    return {
      ...dish,
      custom: dish.id.startsWith('custom-'),
      groupLabel: category.label, department: category.department,
      icon: fallback[dish.group] || fallback[category.taste],
      saved: this.data.favorites.includes(dish.id)
    };
  },
  filterMenu() {
    const {section, group, brandIndex, menuSearch, showSweet, showFavorites} = this.data;
    const query = menuSearch.trim().toLowerCase();
    const department = browseDepartments.find(item => item.id === section);
    const localCategory = localGuide.categories.find(item => item.id === group);
    const localIds = new Set((localCategory ? [localCategory] : localGuide.categories).flatMap(item => item.items));
    const filters = [{id: '', label: '全部'}, ...department.groups.map(([id, label, preferred]) => ({id, label, preferred}))];
    const visible = this.available.filter(item => {
      if (query) return [item.name, item.brand, groups[item.group].label].join(' ').toLowerCase().includes(query);
      if (showSweet) return item.sweet;
      if (showFavorites) return this.data.favorites.includes(item.id);
      if (section === 'nearby') return localIds.has(item.id);
      return groups[item.group].department === section && (!group || item.group === group) &&
        (!brandIndex || item.brand === this.data.brandLabels[brandIndex]);
    }).map(item => this.tile(item));
    this.setData({filters, visible});
  },
  photoFailed(e) {
    this.setData({['photoErrors.' + choose(e)]: true});
  },
  updateCart(items) {
    wx.setStorageSync(draftKey, items);
    const portions = items.reduce((sum, item) => sum + item.qty, 0);
    this.setData({cart: items, portions, quantities: Object.fromEntries(items.map(item => [item.id, item.qty]))});
  },
  changeQty(e) {
    if (this.data.busy) return;
    const id = choose(e);
    const increment = Number(e.currentTarget.dataset.qty);
    const cart = this.data.cart.slice();
    const position = cart.findIndex(item => item.id === id);
    if (position !== -1) {
      const item = {...cart[position], qty: cart[position].qty + increment};
      if (item.qty > 20) return notify('每样餐品最多 20 份');
      if (item.qty > 0) cart[position] = item;
      else cart.splice(position, 1);
    } else if (increment > 0) {
      const dish = this.available.find(item => item.id === id);
      if (!dish) return;
      if (cart.length >= 30) return notify('最多选 30 种餐品');
      const tastes = wx.getStorageSync(tasteKey) || {};
      cart.push(cartItem(dish, tastes[dish.id] || {}));
    }
    this.updateCart(cart);
  },
  changeOption(e) {
    if (this.data.busy) return;
    const {id, key} = e.currentTarget.dataset;
    const item = this.data.cart.find(item => item.id === id);
    if (!item || !Object.hasOwn(options, key) || !Object.hasOwn(item, key) || !options[key][e.detail.value]) return;
    this.updateCart(this.data.cart.map(item =>
      item.id === id ? {...item, [key]: options[key][e.detail.value], [key + 'Index']: Number(e.detail.value)} : item
    ));
    const tastes = wx.getStorageSync(tasteKey) || {};
    const changed = this.data.cart.find(item => item.id === id);
    const preference = Object.fromEntries(Object.keys(options).filter(key => changed[key]).map(key => [key, changed[key]]));
    wx.setStorageSync(tasteKey, {...tastes, [id]: preference});
  },
  async clearCart() {
    if (this.data.busy || !this.data.cart.length) return;
    const {confirm} = await wx.showModal({title: '清空餐盘？', content: '将移除已选餐品，记住的口味偏好仍会保留。', confirmText: '清空', confirmColor: '#b73b58'});
    if (confirm && !this.data.busy) this.updateCart([]);
  },
  async reorder(e) {
    if (this.data.busy) return;
    if (this.data.editingEntry) return notify('请先保存或退出当前修改，再来一单');
    const order = this.data.orders.find(item => item._id === choose(e));
    if (!order) return;
    const available = new Map(this.available.map(dish => [dish.id, dish]));
    const items = order.items.filter(item => available.has(item.id)).map(item => cartItem(available.get(item.id), item));
    if (!items.length) return notify('这单里的餐品都已下架');
    if (this.data.cart.length) {
      const {confirm} = await wx.showModal({title: '替换当前餐盘？', content: '会保留这单的口味，并重新选择开饭时间。', confirmText: '替换'});
      if (!confirm || this.data.busy) return;
    }
    this.updateCart(items);
    const later = shanghaiTime(Date.now() + 3600000);
    this.setData({tab: 'cart', date: later.slice(0, 10), time: later.slice(11, 16), note: order.note || '', fulfillment: order.fulfillment || 'cook', shop: order.shop || ''});
    this.storeCheckout();
    notify(items.length < order.items.length ? '已加入餐盘，跳过已下架餐品' : '已放入餐盘，请确认时间和口味');
  },
  selectKitchenFilter(e) {
    this.setData({kitchenFilter: choose(e)});
    this.filterKitchen();
  },
  filterKitchen() {
    const {orders, tasks, kitchenFilter} = this.data;
    const matches = item => kitchenFilter === 'all' || (!item.cancelledAt && item.done === (kitchenFilter === 'done'));
    this.setData({pendingOrders: orders.filter(item => !item.done && !item.cancelledAt).length, pendingTasks: tasks.filter(item => !item.done && !item.cancelledAt).length,
      kitchenOrders: orders.filter(matches).sort((a, b) => Number(a.done) - Number(b.done) || (a.date + a.time).localeCompare(b.date + b.time)),
      kitchenTasks: tasks.filter(matches).sort((a, b) => Number(a.done) - Number(b.done) || ((a.date && a.time) ? a.date+a.time : '9999').localeCompare((b.date && b.time) ? b.date+b.time : '9999') || a.created - b.created)});
  },
  async save(action, data, finished) {
    if (this.data.busy) return;
    this.setData({busy: true});
    const fingerprint = JSON.stringify(data);
    const pending = this.requestIds[action];
    if (!pending || pending.fingerprint !== fingerprint) {
      const nonce = Math.random().toString(36).slice(2).padEnd(10, '0');
      this.requestIds[action] = {fingerprint, id: Date.now().toString(36) + '-' + nonce};
    }
    try {
      if (this.data.autoReminders && (!pending || pending.fingerprint !== fingerprint)) {
        const templates = this.data.subscriptions;
        const ids = this.data.role === 'owner' && (action === 'accept' || (action === 'status' && data.done))
          ? [templates.newOrder, templates.newTask] : [templates[action + 'Done']];
        // Invoke before the first await so this remains part of the user's tap.
        await this.requestReminders(ids);
      }
      const result = await call(action, {...data, requestId: this.requestIds[action].id});
      delete this.requestIds[action];
      if (finished) finished(result);
      await this.loading;
      await this.refresh();
    } catch (err) {
      notify(err.message || '操作失败');
      if (['MENU_CHANGED','CONFLICT'].includes(err.code)) await this.refresh();
    } finally {
      this.setData({busy: false});
    }
  },
  async requestReminders(templates) {
    const ids = [...new Set(templates.filter(id => typeof id === 'string' && id))].slice(0, 3);
    if (!ids.length || this.subscribing) return '';
    this.subscribing = true;
    this.setData({subscribing: true});
    try {
      const result = await subscribe(ids);
      const messages = {
        accepted: '本次已获提醒授权；发送后仍需再次订阅。',
        partial: '本次仅部分提醒获授权，未允许的提醒不会发送。',
        rejected: '本次未允许提醒，不影响点餐和任务。',
        failed: '本次订阅未成功，可点“订阅一次提醒”重试。',
        unavailable: '当前环境无法订阅，请在手机微信中操作。'
      };
      this.setData({reminderStatus: messages[result]});
      return result;
    } finally {
      this.subscribing = false;
      this.setData({subscribing: false});
    }
  },
  async subscribeKitchen() {
    if (this.data.busy || this.subscribing) return;
    const result = await this.requestReminders(Object.values(this.data.subscriptions));
    if (result) notify(result === 'accepted' ? '本次已获提醒授权' : result === 'partial' ? '仅部分提醒获授权' : '本次未获提醒授权');
  },
  toggleReminders(e) {
    if (this.data.busy || this.subscribing) return;
    const enabled = e.detail.value === true;
    this.setData({autoReminders: enabled});
    wx.setStorageSync(reminderKey, enabled);
  },
  order() {
    const {cart, date, time, note} = this.data;
    if (!cart.length) return notify('餐盘还空着');
    if (!(new Date(`${date}T${time}:00+08:00`).getTime() > Date.now())) return notify('请重新选一个未来的开饭时间');
    const content = {items:cart,date,time,note,fulfillment:this.data.fulfillment,shop:this.data.shop};
    const editing = this.data.editingEntry;
    if (editing?.kind === 'order') return this.save('editEntry',{id:editing.id,revision:editing.revision,content},result => {
      this.finishEditing();notify(result?.pending ? '修改已提交，等待主厨确认' : '订单已修改');
    });
    this.save('order', content, () => {
      this.updateCart([]);
      this.setData({note: ''});
      this.storeCheckout();
      notify('点餐已送到厨房 ♡');
    });
  },
  sendTask() {
    const title = this.data.taskText.trim();
    if (!title) return notify('请先写下要派发的任务');
    const {taskTimed, taskDate, taskTime, taskNote} = this.data;
    if (taskTimed && !(new Date(`${taskDate}T${taskTime}:00+08:00`).getTime() > Date.now())) return notify('请选择未来的任务截止时间');
    const content = {title,note:taskNote,date:taskTimed ? taskDate : '',time:taskTimed ? taskTime : ''};
    const editing = this.data.editingEntry;
    if (editing?.kind === 'task') return this.save('editEntry',{id:editing.id,revision:editing.revision,content},result => {
      this.finishEditing();notify(result?.pending ? '修改已提交，等待主厨确认' : '任务已修改');
    });
    this.save('task', content, () => {
      this.setData({taskText: '', taskNote: '', taskTimed: false});
      this.storeTaskDraft();
      notify('任务已送到厨房 ♡');
    });
  },
  taskPreset(e) {
    if (this.data.busy) return;
    this.setData({taskText: choose(e)});
    this.storeTaskDraft();
  },
  toggleTaskTime(e) {
    if (this.data.busy) return;
    this.setData({taskTimed: e.detail.value});
    this.storeTaskDraft();
  },
  accept(e) {
    this.save('accept', {id: choose(e)}, () => notify('已接单，刷新后可看到进度'));
  },
  status(e) {
    const done = e.currentTarget.dataset.done === 'yes';
    this.save('status', {id: choose(e), done}, () => notify(done ? '已标记完成 ♡' : '已恢复待办'));
  },
  openDishEditor(e) {
    if (this.data.busy) return;
    const id = choose(e);
    const dish = id && this.stock.find(item => item.id === id && item.id.startsWith('custom-'));
    const group = dish && groupChoices.find(item => item.id === dish.group);
    this.setData({detailsOnly:false,showDishEditor: true, editingId: dish ? dish.id : '', newDish: dish ? {...blankDish(), ...dish} : blankDish(),
      groupLabel: group ? group.label : '', formTaste: dish ? groups[dish.group].taste : '',
      formDepartment: dish ? groups[dish.group].department : '',
      formGroupIndex: dish ? groupChoices.findIndex(item => item.id === dish.group) : 0,
      formSpiceIndex: dish ? Math.max(0, options.spice.indexOf(dish.spice)) : 0});
  },
  closeDishEditor() {
    if (!this.data.busy) this.setData({showDishEditor: false});
  },
  chooseDishSpice(e) {
    if (!this.data.busy) this.setData({'newDish.spice': options.spice[Number(e.detail.value)], formSpiceIndex: Number(e.detail.value)});
  },
  chooseDishGroup(e) {
    if (this.data.busy) return;
    const {id, label} = groupChoices[Number(e.detail.value)];
    this.setData({'newDish.group': id, groupLabel: label, formGroupIndex: Number(e.detail.value), formTaste: groups[id].taste, formDepartment: groups[id].department});
  },
  sweetDish(e) {
    this.setData({'newDish.sweet': e.detail.value});
  },
  addDish() {
    if (this.data.detailsOnly) return this.save('dishDetails',{...this.data.newDish,id:this.data.editingId},() => {
      this.setData({showDishEditor:false,detailsOnly:false});notify('餐品详情已更新');
    });
    if (!this.data.newDish.name.trim() || !this.data.newDish.group) return notify('请填写餐品名称并选择分类');
    const editing = this.data.editingId;
    this.save(editing ? 'editDish' : 'addDish', {...this.data.newDish, id: editing}, () => {
      this.setData({newDish: blankDish(), groupLabel: '', showDishEditor: false, editingId: '', photoErrors: {}});
      notify(editing ? '餐品已更新' : '已经加入菜单');
    });
  },
  manageState(e) {
    this.setData({manageState: Number(e.detail.value)});
    this.filterManagement();
  },
  searchManagement(e) {
    this.setData({manageSearch: e.detail.value});
    this.filterManagement();
  },
  filterManagement() {
    const {manageState, manageSearch} = this.data;
    const query = manageSearch.trim().toLowerCase();
    const managed = this.stock.map(item => ({...this.tile(item), hidden: this.hidden.has(item.id)}))
      .filter(item => (manageState === 2 || item.hidden === (manageState === 1)) &&
        [item.name, item.brand, item.groupLabel].join(' ').toLowerCase().includes(query));
    this.setData({managed});
  },
  visibility(e) {
    this.save('visibility', {id: choose(e), hidden: e.currentTarget.dataset.hidden === 'yes'});
  },
  ...extras.methods({groups,cartItem,call,notify,wx,getApp:typeof getApp === 'function' ? getApp : null})
});

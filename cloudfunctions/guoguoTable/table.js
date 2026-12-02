const {createHash, timingSafeEqual} = require('node:crypto');

const COLLECTION = 'guoguo_table';
const roleNames = ['owner', 'guest'];
const requestIdPattern = /^[a-z0-9-]{12,48}$/;
const visitLimit = 50;
const portionOptions = {
  coriander: ['不放香菜', '少放香菜', '正常放香菜'],
  spice: ['不辣', '微辣', '中辣', '很辣'],
  sugar: ['无糖', '三分糖', '半糖', '正常糖'],
  ice: ['去冰', '少冰', '正常冰', '热饮']
};
const success = data => ({ok: true, ...data});
const failure = (message, code = 'INVALID') => ({ok: false, message, code});
const input = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const openidKey = role => role + 'Openid';
const hashKey = role => role + 'Hash';
const digest = text => createHash('sha256').update(text).digest();
function validDue(date, time) {
  const due = new Date(date + 'T' + time + ':00+08:00');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) &&
    Number.isFinite(due.getTime()) && due.getTime() > Date.now() &&
    new Date(due.getTime() + 8 * 3600000).toISOString().slice(0, 10) === date;
}

function getRole(pair, openid) {
  return roleNames.find(role => pair[openidKey(role)] === openid) || '';
}

function verifyInvite(hash, code) {
  return typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) &&
    timingSafeEqual(Buffer.from(hash, 'hex'), digest(code));
}

async function readDocument(ref) {
  try {
    const {data} = await ref.get();
    return (Array.isArray(data) ? data[0] : data) || null;
  } catch (err) {
    if (err.errCode === -502005 || /document .*(?:not exist|not found)|document does not exist/i.test(err.errMsg || err.message || '')) {
      return null;
    }
    throw err;
  }
}

function createHandler(db, catalog, groups, notifications) {
  const collection = db.collection(COLLECTION);
  const stock = new Map(catalog.map(dish => [dish.id, dish]));
  const findDish = (pair, id) => stock.get(id) || pair.dishes.find(dish => dish.id === id);
  async function transact(action) {
    const result = await db.runTransaction(action);
    return result.result === undefined ? result : result.result;
  }
  async function loadState(pair, role) {
    const latest = kind => collection.where({kind}).orderBy('created', 'desc').limit(40).get();
    const [orders, tasks] = await Promise.all([latest('order'), latest('task')]);
    const activity = Object.fromEntries(roleNames.map(name => {
      const record = pair.activity?.[name] || {};
      return [name, {lastSeen: record.lastSeen || 0,
        visits: (record.visits || []).slice(0, visitLimit).map(item => ({at: item.at}))}];
    }));
    return success({role, serverVersion: '1.5.0', activity, dishDetails: pair.dishDetails || {}, dishes: pair.dishes, hidden: pair.hidden, orders: orders.data, tasks: tasks.data,
      subscriptions: notifications?.subscriptions(role) || {}});
  }
  async function recordVisit(event, identity) {
    return transact(async tx => {
      const ref = tx.collection(COLLECTION).doc('pair');
      const pair = await readDocument(ref);
      const role = pair && pair.appid === identity.appid && getRole(pair, identity.openid);
      if (!role) return null;
      const now = Date.now();
      const activity = {...pair.activity};
      const before = activity[role] || {};
      const visits = Array.isArray(before.visits) ? before.visits.slice(0, visitLimit) : [];
      const visitIds = Array.isArray(before.visitIds) ? before.visitIds : visits.map(item => item.id);
      const isNew = !visitIds.includes(event.visitId);
      // Fast foreground switches share an entry; repeated polling only updates activity.
      if (isNew && (!visits.length || now - visits[0].at >= 30000)) {
        visits.unshift({id: event.visitId, at: now});
      }
      if (isNew || !before.lastSeen || now - before.lastSeen >= 60000) {
        activity[role] = {lastSeen: now, visits: visits.slice(0, visitLimit), visitIds: [event.visitId, ...visitIds.filter(id => id !== event.visitId)].slice(0, 100)};
        await ref.update({data: {activity}});
      }
      return {...pair, activity};
    });
  }
  function join(event, identity) {
    const code = input(event.code, 80).toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(code)) return failure('请输入完整的 24 位绑定码');
    return transact(async tx => {
      const ref = tx.collection(COLLECTION).doc('pair');
      const pair = await readDocument(ref);
      if (!pair || pair.appid !== identity.appid) return failure('小餐桌尚未配置', 'SETUP');
      const existing = getRole(pair, identity.openid);
      if (existing) return success({role: existing});
      const role = roleNames.find(item => !pair[openidKey(item)] && verifyInvite(pair[hashKey(item)], code));
      if (!role) return failure('绑定码无效或已经使用');
      await ref.update({data: {[openidKey(role)]: identity.openid, [hashKey(role)]: ''}});
      return success({role});
    });
  }
  function updateMenu(event, identity) {
    return transact(async tx => {
      const ref = tx.collection(COLLECTION).doc('pair');
      const pair = await readDocument(ref);
      if (!pair || pair.appid !== identity.appid || getRole(pair, identity.openid) !== 'owner') {
        return failure('只有主厨可以管理菜单', 'FORBIDDEN');
      }
      if (event.action === 'visibility') {
        if (typeof event.hidden !== 'boolean' || !findDish(pair, event.id)) return failure('没有找到这道菜');
        const hidden = new Set(pair.hidden);
        if (event.hidden) hidden.add(event.id);
        else hidden.delete(event.id);
        await ref.update({data: {hidden: [...hidden]}});
        return success({});
      }
      if (event.action === 'dishDetails') {
        if (!findDish(pair, event.id)) return failure('餐品不存在');
        const image = input(event.image, 500);
        if (image && !/^https:\/\//.test(image)) return failure('请填写 HTTPS 图片链接');
        const details = {...pair.dishDetails?.[event.id], portion: input(event.portion, 40), ingredients: input(event.ingredients, 160), ...(image ? {image, imageNote: '主厨提供的餐品图片', photoCredit: ''} : {})};
        await ref.update({data: {dishDetails: {...pair.dishDetails, [event.id]: details}}});
        return success({});
      }

      const name = input(event.name, 40);
      const group = event.group;
      const image = input(event.image, 500);
      const editing = event.action === 'editDish';
      const existing = editing && pair.dishes.find(dish => dish.id === event.id);
      if (editing && !existing) return failure('只能编辑自己添加的餐品');
      if (!name || typeof group !== 'string' || !Object.hasOwn(groups, group)) return failure('请填写菜名并选择分类');
      if (image) {
        try {
          if (new URL(image).protocol !== 'https:') return failure('配图链接要以 https:// 开头');
        } catch {
          return failure('请检查配图链接');
        }
      }
      const id = editing ? existing.id : 'custom-' + event.requestId;
      if (!editing && findDish(pair, id)) return success({id});
      if (!editing && pair.dishes.length >= 150) return failure('已达到自定义菜品数量上限');
      const dish = {
        id, name, group, image, description: input(event.description, 90), sweet: event.sweet === true,
        badge: '', brand: groups[group].department === 'treat' ? input(event.brand, 20) : '',
        spice: portionOptions.spice.includes(event.spice) ? event.spice : '不辣',
        portion: input(event.portion, 40), ingredients: input(event.ingredients, 160)
      };
      await ref.update({data: {dishes: editing ? pair.dishes.map(item => item.id === id ? dish : item) : [...pair.dishes, dish]}});
      return success({id});
    });
  }
  function entryContent(event, kind, pair, previous) {
    const record = {note: input(event.note, 300)};
    if (kind === 'task') {
      record.title = input(event.title, 100);
      if (!record.title) throw new Error('请写下要派发的任务');
      record.date = input(event.date, 10); record.time = input(event.time, 5);
      if ((record.date || record.time) && !validDue(record.date, record.time) &&
        !(previous && record.date === previous.date && record.time === previous.time)) throw new Error('请选择未来的任务截止时间');
    } else {
      record.date = input(event.date, 10); record.time = input(event.time, 5);
      if (!validDue(record.date, record.time) && !(previous && record.date === previous.date && record.time === previous.time)) throw new Error('请选择晚于现在的开饭时间');
      if (!Array.isArray(event.items) || !event.items.length || event.items.length > 30) throw new Error('请选择 1 到 30 种餐品');
      const seen = new Set();
      record.items = event.items.map(item => {
        if (!item || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 20 || seen.has(item.id)) throw new Error('请检查餐品份数，同一道菜请合并');
        seen.add(item.id);
        const dish = findDish(pair, item.id);
        if (!dish || pair.hidden.includes(item.id)) throw Object.assign(new Error('有餐品已下架，请刷新菜单'), {code: 'MENU_CHANGED'});
        const taste = groups[dish.group].taste;
        const keys = taste === 'drink' ? ['sugar','ice'] : taste === 'food' ? ['coriander','spice'] : [];
        return {id: dish.id, name: dish.brand ? `${dish.brand} · ${dish.name}` : dish.name, qty: item.qty,
          options: keys.map(key => portionOptions[key].includes(item[key]) ? item[key] : portionOptions[key][0]).join(' · ')};
      });
      if (event.fulfillment !== undefined && !['cook','buy'].includes(event.fulfillment)) throw new Error('请选择主厨做或帮我买');
      record.fulfillment = event.fulfillment || 'cook';
      record.shop = record.fulfillment === 'buy' ? input(event.shop, 80) : '';
    }
    return record;
  }
  async function changeEntry(event, identity) {
    return transact(async tx => {
      const table = tx.collection(COLLECTION);
      const pair = await readDocument(table.doc('pair'));
      const role = pair?.appid === identity.appid && getRole(pair, identity.openid);
      if (!role) return failure('请先绑定微信', 'INVITE_REQUIRED');
      const ref = table.doc(event.id), record = await readDocument(ref);
      if (!record || !['order','task'].includes(record.kind)) return failure('记录不存在');
      if (event.action === 'resolveChange') {
        if (role !== 'owner') return failure('只有主厨可以确认变更', 'FORBIDDEN');
        if (typeof event.approve !== 'boolean') return failure('确认格式有误');
        if (record.lastDecision?.id === event.changeId && record.lastDecision.approve === event.approve) return success({});
        const pending = record.pendingChange;
        if (!pending || pending.id !== event.changeId || pending.baseRevision !== (record.revision || 0)) return failure('变更已处理，请刷新', 'CONFLICT');
        if (record.done || record.cancelledAt) return failure('这项记录已结束');
        const update = {pendingChange: null, lastDecision: {id: pending.id, approve: event.approve},
          changeResult: event.approve ? (pending.type === 'cancel' ? '主厨已同意撤回' : '主厨已同意修改') : '主厨未同意变更，保留原内容'};
        if (event.approve) Object.assign(update, pending.type === 'cancel' ? {cancelledAt: Date.now()} : pending.content,
          {revision: (record.revision || 0) + 1, updatedAt: Date.now()});
        await ref.update({data: update}); return success({});
      }
      if (record.by !== role) return failure('只能修改或撤回自己发起的记录', 'FORBIDDEN');
      if (record.lastMutationId === event.requestId || record.pendingChange?.id === event.requestId) return success({pending: !!record.pendingChange});
      if (record.done || record.cancelledAt) return failure('已完成或已撤回的记录不能修改');
      if (!Number.isInteger(event.revision) || event.revision !== (record.revision || 0)) return failure('记录已变化，请刷新后再修改', 'CONFLICT');
      if (record.pendingChange) return failure('已有变更等待主厨确认');
      let content;
      if (event.action === 'editEntry') {
        try {content = entryContent(event.content || {}, record.kind, pair, record);} catch (err) {return failure(err.message, err.code || 'INVALID');}
      }
      if (record.acceptedAt) {
        await ref.update({data: {pendingChange: {id: event.requestId, type: event.action === 'cancelEntry' ? 'cancel' : 'edit',
          baseRevision: record.revision || 0, at: Date.now(), ...(content ? {content} : {})}, changeResult: ''}});
        return success({pending: true});
      }
      await ref.update({data: {...(content || {cancelledAt: Date.now()}), revision: (record.revision || 0) + 1,
        updatedAt: Date.now(), lastMutationId: event.requestId, changeResult: event.action === 'cancelEntry' ? '已撤回' : '已修改'}});
      return success({pending: false});
    });
  }
  async function exportPage(event, pair) {
    if (!['order','task'].includes(event.kind) || !Number.isInteger(event.offset) || event.offset < 0 || event.offset > 100000) return failure('导出参数有误');
    const page = await collection.where({kind: event.kind}).orderBy('created','asc').orderBy('_id','asc').skip(event.offset).limit(100).get();
    return success({records: page.data, hasMore: page.data.length === 100,
      ...(event.offset === 0 ? {menu: {dishes: pair.dishes, hidden: pair.hidden, dishDetails: pair.dishDetails || {}}} : {})});
  }
  async function createEntry(event, identity) {
    const kind = event.action;
    const id = kind + '-' + event.requestId;
    const result = await transact(async tx => {
      const table = tx.collection(COLLECTION);
      const pair = await readDocument(table.doc('pair'));
      const role = pair && pair.appid === identity.appid && getRole(pair, identity.openid);
      if (!role) return failure('请先绑定微信', 'INVITE_REQUIRED');
      const ref = table.doc(id);
      if (await readDocument(ref)) return success({id});
      const record = {kind, created: Date.now(), done: false, by: role, revision: 0};
      try {Object.assign(record, entryContent(event, kind, pair));}
      catch (err) {return failure(err.message, err.code || 'INVALID');}
      await ref.set({data: record});
      const type = kind === 'order' ? 'newOrder' : 'newTask';
      const notification = role === 'guest' ? {event: type, openid: pair.ownerOpenid, id, record} : null;
      return success({id, notification});
    });
    const {notification, ...response} = result;
    if (notification) await notifications?.deliver(notification);
    return response;
  }

  async function updateStatus(event, pair) {
    const result = await transact(async tx => {
      const ref = tx.collection(COLLECTION).doc(event.id);
      const record = await readDocument(ref);
      if (!record) return failure('没有找到这条记录');
      if (record.cancelledAt) return failure('这条记录已撤回');
      if (record.pendingChange) return failure('请先处理待确认的变更');
      if (event.action === 'accept') {
        if (record.done) return failure('这条记录已完成，请先恢复待办');
        if (!record.acceptedAt) await ref.update({data: {acceptedAt: Date.now()}});
        return success({});
      }
      if (record.done === event.done) return success({});
      await ref.update({data: {done: event.done, completedAt: event.done ? Date.now() : null,
        acceptedAt: event.done ? record.acceptedAt || Date.now() : null}});
      const type = record.kind === 'order' ? 'orderDone' : 'taskDone';
      const notification = event.done && record.by === 'guest'
        ? {event: type, openid: pair.guestOpenid, id: event.id, record} : null;
      return success({notification});
    });
    const {notification, ...response} = result;
    if (notification) await notifications?.deliver(notification);
    return response;
  }

  return async function handle(event, identity) {
    if (!identity.openid || !identity.appid) return failure('请在微信小程序内打开', 'FORBIDDEN');
    try {
      const pair = await readDocument(collection.doc('pair'));
      if (!pair || pair.appid !== identity.appid) return failure('小餐桌尚未配置', 'SETUP');
      const role = getRole(pair, identity.openid);
      if (event.action === 'join') return await join(event, identity);
      if (!role) return failure('请先绑定微信', 'INVITE_REQUIRED');
      if (event.action === 'exportPage') return role === 'owner' ? await exportPage(event, pair) : failure('只有主厨可以导出共享数据', 'FORBIDDEN');
      if (['editEntry','cancelEntry','resolveChange'].includes(event.action)) {
        if (!/^(order|task)-[a-z0-9-]{12,48}$/.test(event.id || '') || !requestIdPattern.test(event.requestId || '')) return failure('变更参数有误');
        return await changeEntry(event, identity);
      }
      if (event.action === 'state') {
        if (event.visitId !== undefined && (typeof event.visitId !== 'string' || !requestIdPattern.test(event.visitId))) return failure('访问记录格式有误');
        const own = pair.activity?.[role];
        const needsUpdate = event.visitId && (!own?.visitIds?.includes(event.visitId) || Date.now() - own.lastSeen >= 60000);
        const updated = needsUpdate ? await recordVisit(event, identity) : pair;
        if (!updated) return failure('请先绑定微信', 'INVITE_REQUIRED');
        return await loadState(updated, role);
      }
      if (event.action === 'status' || event.action === 'accept') {
        if (role !== 'owner') return failure('只有主厨可以更新进度', 'FORBIDDEN');
        if (typeof event.id !== 'string' || !/^(task|order)-[a-z0-9-]{12,48}$/.test(event.id) ||
            (event.action === 'status' && typeof event.done !== 'boolean')) return failure('记录格式有误');
        return await updateStatus(event, pair);
      }
      if (event.action === 'visibility' || event.action === 'dishDetails') return await updateMenu(event, identity);
      if (typeof event.requestId !== 'string' || !requestIdPattern.test(event.requestId)) return failure('请求格式有误');
      if (event.action === 'addDish' || event.action === 'editDish') return await updateMenu(event, identity);
      if (event.action === 'order' || event.action === 'task') return await createEntry(event, identity);
      return failure('不支持这项操作');
    } catch (err) {
      console.error('guoguo-table:', err.errCode || err.code || err.name);
      return failure('暂时连不上小餐桌，请稍后重试', 'UNAVAILABLE');
    }
  };
}

module.exports = {createHandler};

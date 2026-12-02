const choice = e => e.currentTarget.dataset.id;
const ratingsKey = 'guoguo-ratings';
const editKey = 'guoguo-editing';
const shopsKey = 'guoguo-shops';
const datasets = ['guoguo-draft','guoguo-checkout','guoguo-task-draft','guoguo-favorites','guoguo-tastes',ratingsKey,shopsKey,editKey];
exports.data = {
  nextMeal: null, homeTasks: [], frequent: [], mealSuggestions: [], ratings: {},
  fulfillment: 'cook', shop: '', savedShops: [], shopDraft: {name:'', specialty:'', note:''},
  detailDish: null, detailItem: null, editingEntry: null, detailsOnly: false,
  backupBusy: false, backupMessage: '', updateReady: false, updateFailed: false
};
exports.methods = ({groups, cartItem, call, notify, wx, getApp}) => {
 const read = key => wx.getStorageSync(key) || {};
 return ({
  initExtras() {
    this.setData({ratings: read(ratingsKey), savedShops: Array.isArray(read(shopsKey)) ? read(shopsKey) : [],
      editingEntry: read(editKey).id ? read(editKey) : null,
      fulfillment: read('guoguo-checkout').fulfillment === 'buy' ? 'buy' : 'cook', shop: read('guoguo-checkout').shop || ''});
  },
  refreshHome() {
    const active = (this.data.orders || []).filter(item => !item.done && !item.cancelledAt).sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
    const counts = {};
    for (const order of this.data.orders || []) if (!order.cancelledAt) for (const item of order.items || []) counts[item.id] = (counts[item.id] || 0) + item.qty;
    const frequent = this.available.filter(item => this.data.ratings[item.id] !== 'less').sort((a,b) =>
      Number(this.data.favorites.includes(b.id)) - Number(this.data.favorites.includes(a.id)) || (counts[b.id] || 0) - (counts[a.id] || 0)).slice(0,6).map(item => this.tile(item));
    this.setData({nextMeal: active[0] || null, frequent,
      homeTasks: (this.data.tasks || []).filter(item => !item.done && !item.cancelledAt).sort((a,b) =>
        ((a.date && a.time) ? a.date+a.time : '9999').localeCompare((b.date && b.time) ? b.date+b.time : '9999')).slice(0,3)});
    if (this.data.mealSuggestions.length) this.validateSuggestions();
  },
  generateMeals() {
    const pool = this.available.filter(item => this.data.ratings[item.id] !== 'less');
    const recent = new Set((this.data.orders || []).filter(item => !item.cancelledAt).slice(0,3).flatMap(item => item.items.map(d => d.id)));
    const pick = (predicate, used) => pool.filter(predicate).filter(item => !used.has(item.id)).map(item => ({item,
      score: Math.random()*2 + (item.sweet ? 2 : 0) + (this.data.favorites.includes(item.id) ? 3 : 0) +
        (this.data.ratings[item.id] === 'like' ? 3 : 0) + (['hunan','sichuan','henan'].includes(item.group) ? 2 : 0) - (recent.has(item.id) ? 3 : 0)}))
      .sort((a,b) => b.score-a.score)[0]?.item;
    const used = new Set(), meals = [];
    for (let n=0;n<3;n++) {
      const rice = pick(d => d.group === 'rice', used), dish = pick(d => groups[d.group].department === 'dish', used), treat = pick(d => groups[d.group].department === 'treat', used);
      const items = [rice,dish,treat].filter(Boolean);
      if (items.length < 3) break;
      items.forEach(item => used.add(item.id));
      meals.push({id: String(n), title: ['甜口好心情','米饭搭档','今天换个味'][n], items: items.map(item => this.tile(item))});
    }
    this.setData({mealSuggestions: meals});
    if (!meals.length) notify('可选餐品不足，试试恢复一些餐品');
  },
  validateSuggestions() {
    const ids = new Set(this.available.map(item => item.id));
    this.setData({mealSuggestions: this.data.mealSuggestions.filter(meal => meal.items.every(item => ids.has(item.id) && this.data.ratings[item.id] !== 'less'))});
  },
  replaceMealDish(e) {
    const {id, dish} = e.currentTarget.dataset;
    const meals = this.data.mealSuggestions.map(meal => ({...meal,items: [...meal.items]}));
    const meal = meals.find(item => item.id === id), index = meal?.items.findIndex(item => item.id === dish);
    if (!meal || index < 0) return;
    const original = meal.items[index];
    const pool = this.available.filter(item => groups[item.group].department === groups[original.group].department &&
      (original.group !== 'rice' || item.group === 'rice') && this.data.ratings[item.id] !== 'less' && !meal.items.some(d => d.id === item.id));
    if (!pool.length) return notify('暂无其他可替换餐品');
    meal.items[index] = this.tile(pool[Math.floor(Math.random()*pool.length)]);
    this.setData({mealSuggestions: meals});
  },
  addMeal(e) {
    if (this.data.busy) return;
    const meal = this.data.mealSuggestions.find(item => item.id === choice(e));
    if (!meal) return;
    const ids = new Set(this.available.map(item => item.id));
    if (!meal.items.every(item => ids.has(item.id))) return notify('餐品已变化，请重新搭配');
    const cart = this.data.cart.map(item => ({...item}));
    for (const dish of meal.items) {
      const existing = cart.find(item => item.id === dish.id);
      if (existing) {if (existing.qty >= 20) return notify('餐品份数已达到上限'); existing.qty++;}
      else cart.push(cartItem(dish, read('guoguo-tastes')[dish.id] || {}));
    }
    if (cart.length > 30) return notify('餐盘最多 30 种餐品');
    this.updateCart(cart); this.setData({tab:'cart'});
  },
  openDish(e) {
    const dish = this.available.find(item => item.id === choice(e));
    if (!dish) return;
    this.setData({detailDish: this.tile(dish), detailItem: cartItem(dish, this.data.cart.find(item => item.id === dish.id) || read('guoguo-tastes')[dish.id] || {})});
  },
  closeDetail() {this.setData({detailDish:null,detailItem:null});},
  copyPhotoSource(e) {
    const dish = this.stock.find(item => item.id === choice(e));
    if (dish?.photoSource) wx.setClipboardData({data:dish.photoSource+'\n'+dish.photoCredit+'\n'+dish.photoLicenseUrl});
  },
  detailOption(e) {
    const {key} = e.currentTarget.dataset, index = Number(e.detail.value);
    if (!this.data.detailItem || !this.data.options[key]?.[index]) return;
    this.setData({['detailItem.'+key]:this.data.options[key][index],['detailItem.'+key+'Index']:index});
  },
  addDetail() {
    if (this.data.busy || !this.data.detailDish) return;
    const dish = this.available.find(item => item.id === this.data.detailDish.id);
    if (!dish) return notify('餐品已下架，请刷新');
    const cart = this.data.cart.map(item => ({...item})), index = cart.findIndex(item => item.id === dish.id);
    const item = cartItem(dish,this.data.detailItem);
    if (index >= 0) item.qty = cart[index].qty;
    else if (cart.length >= 30) return notify('餐盘最多 30 种餐品');
    if (index >= 0) cart[index] = item; else cart.push(item);
    const prefs = Object.fromEntries(['coriander','spice','sugar','ice'].filter(key => item[key]).map(key => [key,item[key]]));
    wx.setStorageSync('guoguo-tastes',{...read('guoguo-tastes'),[item.id]:prefs});
    this.updateCart(cart); this.closeDetail(); notify('已保存口味并放入餐盘');
  },
  rateDish(e) {
    const {id, rating} = e.currentTarget.dataset;
    if (!['like','normal','less'].includes(rating)) return;
    const ratings = {...this.data.ratings,[id]:rating};
    wx.setStorageSync(ratingsKey,ratings); this.setData({ratings}); this.refreshHome();
    notify(rating === 'less' ? '搭配推荐将避开这道餐品' : '已记住你的选择');
  },
  editDetails(e) {
    if (this.data.role !== 'owner' || this.data.busy) return;
    const dish = this.stock.find(item => item.id === choice(e));
    if (!dish) return;
    this.setData({detailDish:null,detailsOnly:true,showDishEditor:true,editingId:dish.id,newDish:{...dish,image:dish.image?.startsWith('https://') ? dish.image : ''}});
  },
  selectFulfillment(e) {
    if (this.data.busy || !['cook','buy'].includes(choice(e))) return;
    this.setData({fulfillment:choice(e)}); this.storeCheckout();
  },
  findEntry(id) {return [...this.data.orders,...this.data.tasks].find(item => item._id === id);},
  async editEntry(e) {
    if (this.data.busy || this.data.editingEntry) return notify('请先保存或退出当前修改');
    const record = this.findEntry(choice(e));
    if (!record || record.by !== this.data.role || record.done || record.cancelledAt || record.pendingChange) return;
    const {confirm} = await wx.showModal({title:'修改这项记录？',content:record.acceptedAt ? '提交后需主厨同意才会生效，原内容继续保留。' : '修改会在提交成功后生效。未提交的餐盘和任务草稿会暂存。',confirmText:'开始修改'});
    if (!confirm || this.data.busy) return;
    const before = Object.fromEntries(datasets.filter(key => key !== editKey).map(key => [key,wx.getStorageSync(key) || null]));
    const kind = record.items ? 'order' : 'task';
    const editingEntry = {id:record._id,kind,revision:record.revision || 0,before};
    wx.setStorageSync(editKey,editingEntry); this.setData({editingEntry});
    if (kind === 'order') {
      const available = new Map(this.available.map(item => [item.id,item]));
      if (!record.items.every(item => available.has(item.id))) {this.finishEditing();return notify('这单有餐品已下架，恢复餐品后再修改');}
      this.updateCart(record.items.map(item => cartItem(available.get(item.id),item)));
      this.setData({tab:'cart',date:record.date,time:record.time,note:record.note || '',fulfillment:record.fulfillment || 'cook',shop:record.shop || ''}); this.storeCheckout();
    } else {
      this.setData({tab:'tasks',taskText:record.title,taskNote:record.note || '',taskTimed:!!record.date,taskDate:record.date || this.data.taskDate,taskTime:record.time || this.data.taskTime}); this.storeTaskDraft();
    }
  },
  finishEditing() {
    const editing = this.data.editingEntry;
    if (!editing) return;
    // Only restore the form snapshots: ratings, favorites and shops may have changed deliberately.
    for (const key of editing.kind === 'order' ? ['guoguo-draft','guoguo-checkout'] : ['guoguo-task-draft']) wx.setStorageSync(key,editing.before[key]);
    wx.setStorageSync(editKey,{});
    const checkout = editing.before['guoguo-checkout'] || {}, task = editing.before['guoguo-task-draft'] || {};
    if (editing.kind === 'order') {
      this.updateCart(editing.before['guoguo-draft'] || []);
      this.setData({date:checkout.date || this.data.date,time:checkout.time || this.data.time,note:checkout.note || '',fulfillment:checkout.fulfillment || 'cook',shop:checkout.shop || ''});
    } else this.setData({taskText:task.taskText || '',taskNote:task.taskNote || '',taskTimed:!!task.taskTimed,taskDate:task.taskDate || this.data.taskDate,taskTime:task.taskTime || this.data.taskTime});
    this.setData({editingEntry:null});
  },
  async cancelEditing() {
    if (this.data.busy) return;
    const {confirm} = await wx.showModal({title:'退出修改？',content:'本次未提交的修改会放弃，恢复原来的草稿。'});
    if (confirm) this.finishEditing();
  },
  async cancelEntry(e) {
    if (this.data.busy) return;
    const record = this.findEntry(choice(e)); if (!record) return;
    const {confirm} = await wx.showModal({title:'撤回这项记录？',content:record.acceptedAt ? '已经接单，撤回申请需主厨确认。' : '撤回后不再进入待办，历史记录仍保留。',confirmText:'申请撤回'});
    if (confirm && !this.data.busy) return this.save('cancelEntry',{id:record._id,revision:record.revision || 0},result => notify(result?.pending ? '已申请撤回，等待主厨确认' : '已撤回'));
  },
  resolveChange(e) {
    const {id, approve, change} = e.currentTarget.dataset;
    return this.save('resolveChange',{id,changeId:change,approve:approve === 'yes'},() => notify('变更已处理'));
  },
  addSavedShop() {
    const {name,specialty,note} = this.data.shopDraft;
    if (!name.trim()) return notify('请填写店名');
    if (this.data.savedShops.length >= 30) return notify('最多收藏 30 家店');
    const savedShops = [...this.data.savedShops,{id:Date.now().toString(36),name:name.trim().slice(0,80),specialty:specialty.trim().slice(0,100),note:note.trim().slice(0,200)}];
    wx.setStorageSync(shopsKey,savedShops);this.setData({savedShops,shopDraft:{name:'',specialty:'',note:''}});
  },
  removeSavedShop(e) {
    const savedShops = this.data.savedShops.filter(item => item.id !== choice(e));
    wx.setStorageSync(shopsKey,savedShops);this.setData({savedShops});
  },
  useSavedShop(e) {
    const shop = this.data.savedShops.find(item => item.id === choice(e));
    if (shop) {this.setData({shop:shop.name,fulfillment:'buy',tab:'cart'});this.storeCheckout();}
  },
  copyShop(e) {
    const shop = this.data.savedShops.find(item => item.id === choice(e));
    if (shop) wx.setClipboardData({data:'新郑龙湖 '+shop.name});
  },
  async exportBackup() {
    if (this.data.backupBusy || this.data.busy || this.data.role !== 'owner') return;
    this.setData({backupBusy:true,backupMessage:'正在整理云端记录…'});
    try {
      const backup = {format:'guoguo-table-backup',version:1,exportedAt:new Date().toISOString(),orders:[],tasks:[],local:Object.fromEntries(datasets.map(key => [key,wx.getStorageSync(key) || null]))};
      for (const [kind,key] of [['order','orders'],['task','tasks']]) {
        for (let offset=0;offset<=100000;offset+=100) {
          const result = await call('exportPage',{kind,offset});
          backup[key].push(...result.records);
          if (result.menu && !backup.menu) backup.menu = result.menu;
          if (!result.hasMore) break;
          if (offset === 100000) throw new Error('记录超过导出上限，请联系主厨分批处理');
        }
      }
      const filename = `guoguo-backup-${Date.now()}.json`, filePath = `${wx.env.USER_DATA_PATH}/${filename}`;
      await new Promise((resolve,reject) => wx.getFileSystemManager().writeFile({filePath,data:JSON.stringify(backup,null,2),encoding:'utf8',success:resolve,fail:reject}));
      this.backupPath = filePath;
      this.setData({backupMessage:`已生成备份：${backup.orders.length} 条订单、${backup.tasks.length} 条任务。请保存文件。`});
      if (wx.shareFileMessage) await new Promise(resolve => wx.shareFileMessage({filePath,fileName:filename,success:resolve,fail:resolve}));
      else this.setData({backupMessage:'当前微信不支持保存文件，请升级微信后再导出。'});
    } catch (err) {this.setData({backupMessage:'导出未完成，请重试；'+(err.message || err.errMsg || '网络异常')});}
    finally {this.setData({backupBusy:false});}
  },
  applyAppUpdate() {
    if (this.data.busy || this.data.backupBusy || this.subscribing) return notify('请等当前操作结束再更新');
    const app = typeof getApp === 'function' ? getApp() : null;
    if (!app?.globalData.updateReady) return notify('微信尚未准备好新版，稍后重新打开再试');
    this.storeCheckout(); this.storeTaskDraft();
    app.updateManager.applyUpdate();
  }
});
};

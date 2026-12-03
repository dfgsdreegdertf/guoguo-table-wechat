import {mealParts, mealShortcut, matchesMenuQuery} from './menu-tools.js';
import {catalog, classify, departments, groupInfo} from './catalog.js';
import {photoSources} from './photo-sources.js';

const $ = selector => document.querySelector(selector);
const icons = {
  chef:'<path d="M6 14a4 4 0 1 1 2-7 4 4 0 0 1 8 0 4 4 0 1 1 2 7v6H6zM6 17h12"/>',
  heart:'<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1Z"/>',
  bowl:'<path d="M3 11h18a9 9 0 0 1-18 0ZM8 21h8M6 8c1-2 3-2 4-2 1-3 5-3 6 0 2 0 3 1 3 2"/>',
  noodles:'<path d="M3 13h18a9 9 0 0 1-18 0ZM6 9l15-5M8 12V8m4 4V7m4 5V6"/>',
  drink:'<path d="M5 8h14l-2 13H7L5 8Zm-1 0h16M12 8l2-5 4-1M9 16h.01m3 2h.01m3-2h.01"/>',
  grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  sparkle:'<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
  clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1" fill="white"/><path d="m8.5 14 2.5 2.5 4.5-5"/>',
  basket:'<path d="m4 10 2 10h12l2-10H4Zm-2 0h20M7 10l4-6m6 6-4-6m-3 10v3m4-3v3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pencil:'<path d="m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4"/>',
  send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2"/>',
  arrow:'<path d="m9 5 7 7-7 7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>'
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icon(element.dataset.icon);
const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emojis = {
  rice:'🍚',noodle:'🍜','rice-noodle':'🍜',bun:'🥟',porridge:'🥣',mala:'🥘',
  drink:'🥤',dessert:'🍨',food:'🍽️'
};
const options = {
  coriander:['不放香菜','少放香菜','正常放香菜'], spice:['不辣','微辣','中辣','很辣'],
  sugar:['半糖','无糖','三分糖','正常糖'], ice:['少冰','去冰','正常冰','热饮']
};
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} };
const favorites = new Set(read('gg-favorites',[]));
const cart = new Map(read('gg-cart',[]));
const expanded = new Set();
let records = [];
let menu = catalog;
let hiddenIds = new Set();
let department = 'staple';
let group = 'all';
let menuView = 'browse';
const kitchenHashes = new Set(['#kitchen','#service-orders','#service-tasks','#manage-menu','#add-dish']);
let isKitchen = kitchenHashes.has(location.hash);
let snapshot = '';
let refreshRequest;
let toastTimer;
function toast(message) {
  const bar = $('#toast');
  bar.textContent = message;
  bar.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{bar.hidden=true;},3200);
}
const mealHint = '按北京时间预约。午饭或晚饭时间已过，就选明天。';
function setMeal([date,time]) {
  $('#meal-date').min = mealParts(new Date())[0];
  $('#meal-date').value = date;
  $('#meal-time').value = time;
}
function resetTime() {
  setMeal(mealParts(new Date(Date.now()+45*60000)));
  $('#meal-feedback').textContent = mealHint;
}
resetTime();
for (const button of document.querySelectorAll('[data-meal]')) {
  button.addEventListener('click',()=>{
    const next = mealShortcut(button.dataset.meal);
    if (!next) return;
    setMeal(next);
    $('#meal-feedback').textContent = '已选 '+next.join(' ')+'（北京时间）';
  });
}
for (const input of [$('#meal-date'),$('#meal-time')]) input.addEventListener('input',()=>{
  $('#meal-feedback').textContent = mealHint;
});


const departmentLabel = id => departments.find(entry=>entry.id===id).label;
const dishLabel = dish => groupInfo[dish.group].label;
const dishEmoji = dish => emojis[dish.group] || emojis[groupInfo[dish.group].taste];
const dishFormGroup = $('#dish-group');
dishFormGroup.innerHTML = departments.map(({label,groups})=>
  '<optgroup label="'+label+'">'+groups.map(([id,name])=>'<option value="'+id+'"'+(id==='home'?' selected':'')+'>'+name+'</option>').join('')+'</optgroup>').join('');

function renderMenu() {
  const dept = departments.find(entry=>entry.id===department);
  const listed = menu.filter(dish=>!hiddenIds.has(dish.id));
  const inDepartment = listed.filter(dish=>groupInfo[dish.group].department===department);
  const filters = [['all','全部'+dept.label],...dept.groups.filter(([id])=>
    id!=='other-treat' || inDepartment.some(dish=>dish.group===id))];
  if (!filters.some(([id])=>id===group)) group = 'all';
  const query = $('#menu-search').value.trim();
  const searching = Boolean(query);
  $('#menu-search-clear').hidden = !query;
  const browsing = menuView==='browse' && !searching;
  $('#menu-rail').hidden = !browsing;
  $('#menu-browser').classList.toggle('quick-view',!browsing);
  $('#favorites').setAttribute('aria-pressed',!searching && menuView==='favorites');
  $('#sweet-menu').setAttribute('aria-pressed',!searching && menuView==='sweet');
  $('#departments').innerHTML = departments.map(({id,label,icon:key})=>
    '<button type="button" data-department="'+id+'" aria-pressed="'+(browsing && id===department)+'">'+icon(key)+label+'</button>').join('');
  $('#menu-rail').innerHTML = filters.map(([id,label,preferred])=>
    '<button type="button" data-group="'+id+'" aria-pressed="'+(id===group)+'">'+
    (preferred ? '<span class="rail-heart">'+icon('heart')+'</span>' : '')+label+'</button>').join('');
  const shown = searching ? listed.filter(dish=>matchesMenuQuery(query, dish.name, dish.description,
    dishLabel(dish), departmentLabel(groupInfo[dish.group].department), dish.badge, dish.sweet ? '甜口推荐' : '')) :
    menuView==='favorites' ? listed.filter(dish=>favorites.has(dish.id)) :
    menuView==='sweet' ? listed.filter(dish=>dish.sweet) :
    inDepartment.filter(dish=>group==='all' || dish.group===group);
  const title = searching ? '全菜单搜索结果' : menuView==='favorites' ? '我的收藏' : menuView==='sweet' ? '甜口推荐' :
    group==='all' ? '全部'+dept.label : groupInfo[group].label;
  $('#menu-list-title').textContent = title;
  $('#menu-list-count').textContent = (browsing && groupInfo[group]?.preferred ? '果果爱吃 · ' : '')+shown.length+' 样';
  $('#menu-grid').innerHTML = shown.map(dish=>{
    const name = html(dish.name);
    const id = html(dish.id);
    const badge = dish.badge || (dish.sweet ? '甜口推荐' : '');
    return '<article class="food-card"><div class="food-media"><span aria-hidden="true">'+dishEmoji(dish)+'</span>'+
      (dish.image ? '<img src="'+html(dish.image)+'" alt="'+name+'" loading="lazy" referrerpolicy="no-referrer">' : '')+
      '<button class="heart-button" data-favorite="'+id+'" aria-label="收藏 '+name+'" aria-pressed="'+favorites.has(dish.id)+'">'+icon('heart')+'</button></div>'+
      '<div class="food-body"><div><h4>'+name+'</h4><p>'+html(dish.description)+'</p><div class="food-labels">'+
      '<span>'+dishLabel(dish)+'</span>'+(badge ? '<span class="food-badge">'+html(badge)+'</span>' : '')+
      '</div></div><button class="add-button" data-add="'+id+'" aria-label="添加 '+name+'">'+icon('plus')+'</button></div></article>';
  }).join('') || '<div class="empty grid-empty">'+(searching ? '没找到这道菜，换个关键词试试。' : menuView==='favorites' ? '这里还没有在售的收藏菜品。' : '这个分类暂时没有在售菜品。')+'</div>';
  for (const img of $('#menu-grid').querySelectorAll('img')) img.addEventListener('error',()=>{img.hidden=true;});
}

function renderManagement() {
  const query = $('#manage-search').value.trim().toLowerCase();
  const state = $('#manage-state').value;
  const shown = menu.filter(dish=>{
    const hidden = hiddenIds.has(dish.id);
    return (state==='all' || hidden===(state==='hidden')) &&
      (dish.name+' '+dishLabel(dish)+' '+departmentLabel(groupInfo[dish.group].department)).toLowerCase().includes(query);
  });
  $('#manage-list').innerHTML = shown.map(dish=>{
    const hidden = hiddenIds.has(dish.id);
    const name = html(dish.name);
    return '<article class="manage-item"><div class="manage-thumb"><span aria-hidden="true">'+dishEmoji(dish)+'</span>'+
      (dish.image ? '<img src="'+html(dish.image)+'" alt="" loading="lazy" referrerpolicy="no-referrer">' : '')+
      '</div><div class="manage-copy"><strong>'+name+'</strong><small>'+departmentLabel(groupInfo[dish.group].department)+' / '+dishLabel(dish)+
      (hidden ? ' · 已下架' : '')+'</small></div><button class="outline" type="button" data-menu-id="'+html(dish.id)+
      '" data-hidden="'+!hidden+'" aria-label="'+(hidden?'恢复 ':'下架 ')+name+'">'+(hidden?'恢复上架':'下架')+'</button></article>';
  }).join('') || '<div class="empty">没有符合条件的菜品。</div>';
  for (const img of $('#manage-list').querySelectorAll('img')) img.addEventListener('error',()=>{img.hidden=true;});
}
function tasteSelect(key,label,item,id) {
  return '<label>'+label+'<select data-taste="'+key+'" data-id="'+html(id)+'">'+options[key].map(value=>'<option'+(value===item[key]?' selected':'')+'>'+value+'</option>').join('')+'</select></label>';
}
function renderCart() {
  const total = [...cart.values()].reduce((sum,item)=>sum+item.qty,0);
  $('#plate-count').textContent = total+' 份';
  $('#mobile-count').textContent = total;
  $('#mobile-dock').hidden = isKitchen;
  $('#cart').innerHTML = [...cart].map(([id,item])=>{
    const type = item.taste || (item.category==='drink' ? 'drink' : 'food');
    const taste = type==='dessert' ? [] : type==='drink' ? [['sugar','甜度'],['ice','冰量']] : [['coriander','香菜'],['spice','辣度']];
    const desc = taste.map(([key])=>item[key]).join(' · ');
    return '<div class="cart-item"><div class="cart-top"><strong>'+html(item.name)+'</strong>'+
      '<div class="qty"><button type="button" data-qty="-1" data-id="'+html(id)+'" aria-label="减少 '+html(item.name)+'">'+icon('minus')+'</button>'+
      '<span>'+item.qty+'</span><button type="button" data-qty="1" data-id="'+html(id)+'" aria-label="增加 '+html(item.name)+'">'+icon('plus')+'</button></div></div>'+
      (taste.length ? '<details data-id="'+html(id)+'"'+(expanded.has(id)?' open':'')+'><summary>'+html(desc)+'</summary><div class="taste-fields">'+
      taste.map(([key,label])=>tasteSelect(key,label,item,id)).join('')+'</div></details>' : '')+'</div>';
  }).join('') || '<div class="empty cart-empty">'+icon('basket')+'<strong>餐盘空空的</strong>点菜品旁的 ＋，把它加进来</div>';
  for (const details of $('#cart').querySelectorAll('details')) details.addEventListener('toggle',()=>{
    if (details.open) expanded.add(details.dataset.id);
    else expanded.delete(details.dataset.id);
  });
}
function editCart(id, amount) {
  const dish = menu.find(d=>d.id===id);
  const item = cart.get(id);
  if (amount>0 && hiddenIds.has(id)) { toast('这道菜已经下架');return false; }
  if (!item && (!dish || amount<1)) return false;
  if (!item && cart.size >= 50) { toast('餐盘最多可选 50 种菜品');return false; }
  if ((item?.qty ?? 0)+amount > 30) { toast('每道菜最多 30 份');return false; }
  if (item && item.qty+amount===0) {
    cart.delete(id);
    expanded.delete(id);
  } else if (item) {
    item.qty += amount;
  } else {
    const {name} = dish;
    const {taste} = groupInfo[dish.group];
    const preferences = taste==='dessert' ? {} : taste==='drink' ? {sugar:'半糖',ice:'少冰'} :
      {coriander:'不放香菜',spice:dish.spice || '不辣'};
    cart.set(id,{name,taste,qty:1,...preferences});
  }
  save('gg-cart',[...cart]);
  renderCart();
  return true;
}
$('#departments').addEventListener('click',event=>{
  const button=event.target.closest('[data-department]');
  if (!button) return;
  $('#menu-search').value='';
  department=button.dataset.department;
  group='all';
  menuView='browse';
  renderMenu();
  $('#departments').querySelector('[aria-pressed=true]').focus({preventScroll:true});
});
$('#menu-rail').addEventListener('click',event=>{
  const button=event.target.closest('[data-group]');
  if (!button) return;
  group=button.dataset.group;
  renderMenu();
  $('#menu-rail').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  if ($('#menu-list-title').getBoundingClientRect().top < 72) {
    $('#menu-list-title').scrollIntoView({block:'start'});
  }
});
$('#menu-search').addEventListener('input', renderMenu);
$('#menu-search-clear').addEventListener('click',()=>{
  $('#menu-search').value='';
  renderMenu();
  $('#menu-search').focus();
});
$('#favorites').addEventListener('click',()=>{
  if ($('#menu-search').value.trim()) menuView='browse';
  $('#menu-search').value='';
  menuView=menuView==='favorites' ? 'browse' : 'favorites';
  renderMenu();
});
$('#sweet-menu').addEventListener('click',()=>{
  if ($('#menu-search').value.trim()) menuView='browse';
  $('#menu-search').value='';
  menuView=menuView==='sweet' ? 'browse' : 'sweet';
  renderMenu();
});
$('#manage-search').addEventListener('input',renderManagement);
$('#manage-state').addEventListener('change',renderManagement);
$('#menu-grid').addEventListener('click',event=>{
  const heart=event.target.closest('[data-favorite]');
  const add=event.target.closest('[data-add]');
  if (heart) {
    const id=heart.dataset.favorite;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    save('gg-favorites',[...favorites]);
    if (menuView==='favorites') renderMenu();
    else heart.setAttribute('aria-pressed',favorites.has(id));
  }
  if (add && editCart(add.dataset.add,1)) toast('已加进果果的餐盘');
});
$('#cart').addEventListener('click',event=>{
  const button=event.target.closest('[data-qty]');
  if (!button) return;
  const {id,qty}=button.dataset;
  editCart(id,Number(qty));
  $('#cart').querySelector('[data-qty="'+qty+'"][data-id="'+CSS.escape(id)+'"]')?.focus();
});
$('#cart').addEventListener('change',event=>{
  const select=event.target.closest('[data-taste]');
  if (!select) return;
  const item=cart.get(select.dataset.id);
  item[select.dataset.taste]=select.value;
  save('gg-cart',[...cart]);
  select.closest('details').querySelector('summary').textContent =
    (item.taste==='drink' || item.category==='drink') ? item.sugar+' · '+item.ice : item.coriander+' · '+item.spice;
});
function renderRecords() {
  const orderRows=records.filter(row=>row.kind==='order');
  const taskRows=records.filter(row=>row.kind==='task');
  $('#pending-orders').textContent=orderRows.filter(row=>!row.done).length;
  $('#pending-tasks').textContent=taskRows.filter(row=>!row.done).length;
  const render=(rows,kind,kitchen)=>rows.map(row=>{
    const order=kind==='order';
    const status=row.done ? (order?'已做好':'已完成') : (order?'等开饭':'待完成');
    const title=order ? row.date+' '+row.time+' 开饭' : row.title;
    const lines=order ? '<ul class="record-lines">'+row.items.map(item=>
      '<li>'+html(item.name)+' × '+item.qty+' <span class="muted">'+html(item.options.join(' · '))+'</span></li>').join('')+'</ul>' : '';
    return '<article class="record"><div class="record-head"><strong>'+html(title)+'</strong><span class="state'+(row.done?' done':'')+'">'+status+'</span></div>'+lines+
      (row.note ? '<p class="record-note">留言 · '+html(row.note)+'</p>' : '')+
      (kitchen ? '<div class="record-actions"><button class="outline" data-status="'+html(row.id)+'" data-done="'+!row.done+'">'+(row.done?'恢复待办':order?'标记已做好':'标记完成')+'</button></div>' : '')+'</article>';
  }).join('');
  $('#guest-orders').innerHTML=render(orderRows,'order',false) || '<div class="empty">还没点过餐。提交后可以在这里看预约时间和厨房状态。</div>';
  $('#guest-tasks').innerHTML=render(taskRows,'task',false) || '<div class="empty">果果还没有派发任务。</div>';
  const kitchenOrders=[...orderRows].sort((a,b)=>Number(a.done)-Number(b.done) ||
    (!a.done && !b.done ? (a.date+' '+a.time).localeCompare(b.date+' '+b.time) : 0));
  $('#kitchen-orders').innerHTML=render(kitchenOrders,'order',true) || '<div class="empty">还没有新订单。果果点餐后，菜品和预约时间会出现在这里。</div>';
  $('#kitchen-tasks').innerHTML=render(taskRows,'task',true) || '<div class="empty">还没有跑腿任务。</div>';
}
async function api(data) {
  const response=await fetch('/api/table',data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {cache:'no-store'});
  const result=await response.json();
  if (!response.ok) throw new Error(result.message || '小餐桌暂时连不上');
  return result;
}
async function refresh(force = false) {
  if (refreshRequest) {
    if (!force) return refreshRequest;
    await refreshRequest.catch(()=>{});
    return refresh();
  }
  refreshRequest = (async ()=>{
    const next = await api();
    const packed = JSON.stringify(next);
    if (packed!==snapshot) {
      const menuRows = list => list.filter(row=>row.kind==='dish' || row.kind==='visibility');
      if (JSON.stringify(menuRows(next))!==JSON.stringify(menuRows(records))) {
        menu=[...catalog,...next.filter(row=>row.kind==='dish').map(row=>({...row,group:classify(row)}))];
        hiddenIds = new Set(next.filter(row=>row.kind==='visibility').map(row=>row.id));
        const removed = [...cart.keys()].filter(id=>hiddenIds.has(id));
        if (removed.length) {
          for (const id of removed) { cart.delete(id);expanded.delete(id); }
          save('gg-cart',[...cart]);
          renderCart();
          toast('有菜品已下架，已从餐盘移除');
        }
        renderMenu();
        renderManagement();
      }
      records=next;
      snapshot=packed;
      renderRecords();
    }
  })();
  try { await refreshRequest; }
  finally { refreshRequest = null; }
}
const pendingForms = new WeakMap();
async function submit(form, data, success, after) {
  const button=form.querySelector('button[type=submit]');
  if (button.disabled) return;
  button.disabled=true;
  const signature=JSON.stringify(data);
  const previous=pendingForms.get(form);
  const id=previous?.signature===signature ? previous.id : crypto.randomUUID();
  pendingForms.set(form,{signature,id});
  try {
    await api({...data,id});
    pendingForms.delete(form);
    after();
    toast(success);
    await refresh(true).catch(()=>{});
  } catch (err) {
    toast(err.message || '提交失败，请再试一次');
    if (data.kind==='order') await refresh(true).catch(()=>{});
  }
  finally { button.disabled=false; }
}
$('#order-form').addEventListener('submit',event=>{
  event.preventDefault();
  if (!cart.size) return toast('先选几样想吃的吧');
  const form=event.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  if (new Date(data.date+'T'+data.time+':00+08:00').getTime()<=Date.now()) return toast('请选择晚于现在的开饭时间');
  $('#menu-grid').inert = true;
  $('#cart').inert = true;
  submit(form,{kind:'order',...data,items:[...cart].map(([dishId,item])=>({dishId,...item}))},'点餐已送到厨房 ♡',()=>{
    cart.clear();
    expanded.clear();
    save('gg-cart',[]);
    form.reset();
    resetTime();
    renderCart();
  }).finally(()=>{
    $('#menu-grid').inert = false;
    $('#cart').inert = false;
  });
});
$('#task-form').addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const title=new FormData(form).get('title').trim();
  if (!title) return toast('先写下想派发的任务');
  submit(form,{kind:'task',title},'任务已派发 ♡',()=>form.reset());
});
$('#dish-form').addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  if (!data.name.trim()) return toast('请输入菜品或饮料名称');
  submit(form,{kind:'dish',...data,sweet:data.sweet==='on'},'已加入果果的菜单 ♡',()=>form.reset());
});
$('#manage-list').addEventListener('click',async event=>{
  const button=event.target.closest('[data-menu-id]');
  if (!button || button.disabled) return;
  const {menuId,hidden}=button.dataset;
  button.disabled=true;
  try {
    await api({action:'visibility',id:menuId,hidden:hidden==='true'});
    await refresh(true);
    toast(hidden==='true' ? '菜品已下架' : '菜品已恢复上架');
  } catch (err) { toast(err.message); }
  finally { button.disabled=false; }
});
$('#kitchen').addEventListener('click',async event=>{
  const button=event.target.closest('[data-status]');
  if (!button || button.disabled) return;
  button.disabled=true;
  try {
    await api({action:'status',id:button.dataset.status,done:button.dataset.done==='true'});
    await refresh(true);
    toast('状态已更新');
  } catch (err) { toast(err.message); }
  finally { button.disabled=false; }
});
function renderMode() {
  $('#guest').hidden=isKitchen;
  document.body.classList.toggle('guest-mode',!isKitchen);
  $('#kitchen').hidden=!isKitchen;
  $('#manage-link').hidden=!isKitchen;
  for (const link of document.querySelectorAll('.nav-link:not(#manage-link)')) link.hidden=isKitchen;
  if (isKitchen) renderManagement();
  for (const button of document.querySelectorAll('[data-role-view]')) {
    button.setAttribute('aria-pressed', (button.dataset.roleView==='kitchen')===isKitchen);
  }
  renderCart();
}
for (const button of document.querySelectorAll('[data-role-view]')) button.addEventListener('click',()=>{
  const next = button.dataset.roleView==='kitchen';
  if (next===isKitchen) return;
  isKitchen=next;
  history.replaceState(null,'',isKitchen?'#kitchen':location.pathname+location.search);
  renderMode();
  scrollTo({top:0,behavior:'instant'});
  refresh().catch(err=>toast(err.message));
});
for (const link of document.querySelectorAll('.nav-link,.brand')) link.addEventListener('click',()=>{
  if (link.id!=='manage-link' && isKitchen) { isKitchen=false;renderMode(); }
  for (const nav of document.querySelectorAll('.nav-link')) nav.classList.toggle('active',nav.hash===link.hash);
});
window.addEventListener('hashchange',()=>{
  const next = kitchenHashes.has(location.hash);
  if (next!==isKitchen) { isKitchen=next; renderMode(); }
});
$('#credit-links').innerHTML=catalog.filter(dish=>photoSources[dish.id]).map(dish=>
  '<li><a target="_blank" rel="noopener noreferrer" href="'+html(photoSources[dish.id])+'">'+html(dish.name)+'</a></li>').join('');
$('#credits-btn').addEventListener('click',()=>$('#credits').showModal());
renderMenu();
renderMode();
renderRecords();
refresh().catch(err=>toast(err.message));
setInterval(()=>{if (!document.hidden) refresh().catch(()=>{});},6000);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh().catch(()=>{});});

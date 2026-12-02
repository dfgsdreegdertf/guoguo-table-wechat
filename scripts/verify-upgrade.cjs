const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {createHandler} = require('../cloudfunctions/guoguoTable/table');
const menu = require('../miniprogram/menu');
const clone = x => JSON.parse(JSON.stringify(x));
const event = (id, other={}) => ({currentTarget:{dataset:{id,...other}}});

function database() {
  const records = new Map([['pair',{appid:'app',ownerOpenid:'chef',guestOpenid:'guest',dishes:[],hidden:[]}]]);
  const table = {doc:id=>({get:async()=>({data:clone(records.get(id)||null)}),set:async({data})=>records.set(id,{_id:id,...clone(data)}),update:async({data})=>records.set(id,{...records.get(id),...clone(data)})}),
    where:({kind})=>{let offset=0,limit=100; const query={orderBy:()=>query,skip:n=>{offset=n;return query;},limit:n=>{limit=n;return query;},get:async()=>({data:[...records.values()].filter(x=>x.kind===kind).sort((a,b)=>a.created-b.created||a._id.localeCompare(b._id)).slice(offset,offset+limit)})};return query;}};
  let serial=Promise.resolve(); const db={collection:()=>table,runTransaction:action=>{const pending=serial.then(async()=>({result:await action(db)}));serial=pending.catch(()=>{});return pending;}};
  return {records,handler:createHandler(db,menu.catalog,menu.groups)};
}
async function server() {
  const {records,handler:handle}=database();
  const guest={appid:'app',openid:'guest'},chef={appid:'app',openid:'chef'};
  const due=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const make={action:'order',requestId:'make-order-00001',date:due,time:'18:00',items:[{id:'rice',qty:1}],fulfillment:'buy',shop:'龙湖店'};
  const made=await handle(make,guest); assert.equal(made.ok,true);const id=made.id;
  assert.equal(records.get(id).fulfillment,'buy'); assert.equal(records.get(id).shop,'龙湖店');
  const edit={action:'editEntry',id,requestId:'edit-order-00001',revision:0,content:{...make,note:'不放葱',items:[{id:'rice',qty:2}],fulfillment:'cook'}};
  assert.equal((await handle(edit,chef)).code,'FORBIDDEN');
  assert.equal((await handle(edit,guest)).pending,false);
  assert.equal(records.get(id).items[0].qty,2);assert.equal(records.get(id).shop,'');
  await handle(edit,guest);assert.equal(records.get(id).revision,1,'Retries must not reapply changes');
  assert.equal((await handle({...edit,requestId:'edit-order-00002'},guest)).code,'CONFLICT');
  assert.equal((await handle({action:'accept',id},chef)).ok,true);
  const queued={...edit,requestId:'edit-order-00003',revision:1,content:{...make,items:[{id:'rice',qty:3}]}};
  assert.equal((await handle(queued,guest)).pending,true);
  assert.equal(records.get(id).items[0].qty,2,'Accepted order must retain original content until approval');
  assert.equal((await handle({action:'status',id,done:true},chef)).ok,false);
  const decision={action:'resolveChange',id,requestId:'decision-0000001',changeId:queued.requestId,approve:true};
  assert.equal((await handle(decision,guest)).code,'FORBIDDEN');
  assert.equal((await handle(decision,chef)).ok,true);assert.equal(records.get(id).items[0].qty,3);
  assert.equal((await handle(decision,chef)).ok,true);assert.equal(records.get(id).revision,2);
  const cancel={action:'cancelEntry',id,revision:2,requestId:'cancel-order-0001'};
  assert.equal((await handle(cancel,guest)).pending,true);
  const reject={...decision,requestId:'decision-0000002',changeId:cancel.requestId,approve:false};
  await handle(reject,chef);assert.ok(!records.get(id).cancelledAt);assert.equal(records.get(id).revision,2);
  await handle({...cancel,requestId:'cancel-order-0002'},guest);
  await handle({...decision,requestId:'decision-0000003',changeId:'cancel-order-0002'},chef);
  assert.ok(records.get(id).cancelledAt);
  assert.equal((await handle({action:'status',id,done:true},chef)).ok,false);
  const task=await handle({action:'task',title:'取快递',requestId:'make-task-000001'},guest);
  assert.equal((await handle({action:'cancelEntry',id:task.id,revision:0,requestId:'cancel-task-0001'},guest)).pending,false);
  assert.ok(records.has(task.id),'Cancellation must retain history');
  const task2=await handle({action:'task',title:'带奶茶',requestId:'make-task-000002'},guest);
  const edits=[1,2].map(n=>handle({action:'editEntry',id:task2.id,revision:0,requestId:'parallel-edit-000'+n,content:{title:'更新'+n}},guest));
  const results=await Promise.all(edits);assert.equal(results.filter(x=>x.ok).length,1);
  const changePhoto={action:'dishDetails',id:'rice',portion:'一人份',ingredients:'大米、水',image:'https://example.com/rice.jpg'};
  assert.equal((await handle(changePhoto,guest)).code,'FORBIDDEN');await handle(changePhoto,chef);
  const state=await handle({action:'state'},chef);assert.equal(state.dishDetails.rice.portion,'一人份');
  assert.equal((await handle({...changePhoto,image:'http://example.com/a'},chef)).ok,false);
  assert.equal((await handle({action:'exportPage',kind:'order',offset:0},guest)).code,'FORBIDDEN');
  for(let i=0;i<205;i++)records.set('order-test-'+i,{_id:'order-test-'+i,kind:'order',created:i,by:'guest',done:false});
  const backup=[];for(let offset=0;;offset+=100){const result=await handle({action:'exportPage',kind:'order',offset},chef);backup.push(...result.records);if(!result.hasMore)break;}
  assert.equal(backup.length,206);assert.equal(new Set(backup.map(x=>x._id)).size,206);
  const exportResult=await handle({action:'exportPage',kind:'task',offset:0},chef);
  assert.equal(JSON.stringify(exportResult).includes('ownerOpenid'),false);
  assert.equal(JSON.stringify(exportResult).includes('Hash'),false);
  console.log('PASS: creator-only edit/cancel, accepted-change approval/rejection, optimistic concurrency, duplicate retries, terminal guards, buy/cook fields, detail permissions, full paged export without binding secrets.');
}
async function client() {
  const storage=new Map(),calls=[],toasts=[];let page,write,shared;
  const state={ok:true,serverVersion:'1.5.0',role:'guest',dishes:[],hidden:[],orders:[],tasks:[]};
  const app={globalData:{updateReady:true},updateManager:{applyUpdate:()=>calls.push('updated')}};
  const wx={getStorageSync:key=>storage.get(key),setStorageSync:(key,value)=>storage.set(key,clone(value)),
    showModal:async()=>({confirm:true}),showToast:({title})=>toasts.push(title),setClipboardData:()=>{},env:{USER_DATA_PATH:'/user'},
    getFileSystemManager:()=>({writeFile:args=>{write=JSON.parse(args.data);args.success();}}),shareFileMessage:args=>{shared=args.filePath;args.success();},
    cloud:{callFunction:async({data})=>{calls.push(data);return {result:data.action==='state'?clone(state):data.action==='exportPage'?{ok:true,records:[],hasMore:false,menu:{dishes:[],hidden:[]}}:{ok:true,pending:true}};}}};
  const file=path.join(__dirname,'../miniprogram/pages/table/index.js');
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:name => name === '../../config' ? {envId:'test-environment'} : createRequire(file)(name),wx,console,getApp:()=>app,setTimeout:()=>1,clearTimeout(){},Page:def=>{page=def;}});
  page.data=clone(page.data);page.setData=patch=>{for(const[key,value]of Object.entries(patch)){const parts=key.split('.');let target=page.data;for(const part of parts.slice(0,-1))target=target[part]||={};target[parts.at(-1)]=value;}};
  page.onLoad();await page.refresh();assert.equal(page.data.tab,'home');
  page.generateMeals();assert.equal(page.data.mealSuggestions.length,3);
  for(const meal of page.data.mealSuggestions){assert.equal(meal.items[0].group,'rice');assert.equal(menu.groups[meal.items[1].group].department,'dish');assert.equal(menu.groups[meal.items[2].group].department,'treat');}
  const chosen=page.data.mealSuggestions[0].items[1];page.rateDish(event(chosen.id,{rating:'less'}));page.generateMeals();assert.ok(page.data.mealSuggestions.every(meal=>meal.items.every(item=>item.id!==chosen.id)));
  page.addMeal(event('0'));assert.equal(page.data.cart.length,3);
  const existing=clone(page.data.cart);page.openDish(event('rice'));page.detailOption({...event('',{key:'coriander'}),detail:{value:1}});page.addDetail();assert.equal(page.data.cart.find(x=>x.id==='rice').coriander,'少放香菜');
  page.selectFulfillment(event('buy'));page.handleInput({currentTarget:{dataset:{field:'shop'}},detail:{value:'喜欢的小店'}});
  assert.equal(storage.get('guoguo-checkout').fulfillment,'buy');
  const original=clone(page.data.cart);
  state.orders=[{_id:'order-edit-0000001',kind:'order',by:'guest',revision:4,date:'2099-01-01',time:'18:00',items:[{id:'rice',qty:2,options:'不放香菜 · 不辣'}],done:false}];
  await page.refresh();await page.editEntry(event(state.orders[0]._id));assert.equal(page.data.editingEntry.revision,4);assert.equal(page.data.cart.length,1);
  await page.reorder(event(state.orders[0]._id));assert.equal(page.data.cart.length,1);assert.ok(toasts.at(-1).includes('退出当前修改'));
  page.onLoad();assert.ok(page.data.editingEntry,'Interrupted edit must be recoverable after reload');await page.refresh();
  await page.cancelEditing();assert.deepEqual(clone(page.data.cart),original);
  state.orders[0].acceptedAt=Date.now();await page.refresh();await page.editEntry(event(state.orders[0]._id));
  page.order();for(let i=0;i<30&&page.data.busy;i++)await Promise.resolve();
  const editCall=calls.find(x=>x.action==='editEntry');assert.equal(editCall.revision,4);assert.equal(editCall.content.items[0].qty,2);assert.equal(page.data.editingEntry,null);
  assert.deepEqual(clone(page.data.cart),original);
  page.setData({shopDraft:{name:'龙湖好吃店',specialty:'鸡腿饭',note:'少辣'}});page.addSavedShop();assert.equal(storage.get('guoguo-shops').length,1);
  page.useSavedShop(event(page.data.savedShops[0].id));assert.equal(page.data.fulfillment,'buy');assert.equal(page.data.shop,'龙湖好吃店');
  page.setData({role:'owner'});await page.exportBackup();assert.equal(write.format,'guoguo-table-backup');assert.ok(shared.endsWith('.json'));assert.ok(!page.data.backupBusy);
  page.applyAppUpdate();assert.ok(calls.includes('updated'));assert.ok(storage.get('guoguo-task-draft'));
  console.log('PASS: home summary, rice/dish/treat recommendations, dislike exclusion, detail taste selection, buy/cook persistence, interrupted edit recovery, original draft restore, shop favorites, export file and saved-draft update.');
}
(async()=>{await server();await client();})().catch(err=>{console.error(err);process.exitCode=1;});

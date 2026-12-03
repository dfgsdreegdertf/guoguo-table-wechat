const text = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const legacyGroups = {rice:'rice', noodle:'noodle', dish:'home', drink:'other-treat'};
const menuIdPattern = /^[a-z0-9-]{1,48}$/;
const corianderOptions = new Set(['不放香菜', '少放香菜', '正常放香菜']);
const spiceOptions = new Set(['不辣', '微辣', '中辣', '很辣']);
const sugarOptions = new Set(['无糖', '三分糖', '半糖', '正常糖']);
const iceOptions = new Set(['去冰', '少冰', '正常冰', '热饮']);
const choice = (value, allowed) => allowed.has(value) ? value : '';
const json = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
const error = (message, status = 400) => json({message}, status);

function clean(kind, body, groups) {
  if (kind === 'task') {
    const title = text(body.title, 100);
    return title ? {title} : null;
  }
  if (kind === 'dish') {
    const name = text(body.name, 40);
    const group = body.group ?? (Object.hasOwn(legacyGroups,body.category) ? legacyGroups[body.category] : '');
    if (!name || !Object.hasOwn(groups,group)) return null;
    const image = text(body.image, 1000);
    if (image) {
      try { if (new URL(image).protocol !== 'https:') return null; }
      catch { return null; }
    }
    return {name, group, category:groups[group].category, description: text(body.description, 90), sweet: body.sweet === true, image};
  }
  const date = text(body.date, 10);
  const time = text(body.time, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const due = new Date(date + 'T' + time + ':00+08:00');
  if (!Number.isFinite(due.getTime()) || due.getTime() <= Date.now() ||
      new Date(due.getTime() + 8 * 3600000).toISOString().slice(0, 10) !== date) return null;
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) return null;
  const items = [];
  for (const item of body.items) {
    if (!item || !text(item.name, 40) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 30) return null;
    if (item.dishId !== undefined && (typeof item.dishId !== 'string' || !menuIdPattern.test(item.dishId))) return null;
    const options = [
      choice(item.coriander, corianderOptions), choice(item.spice, spiceOptions),
      choice(item.sugar, sugarOptions), choice(item.ice, iceOptions)
    ].filter(Boolean);
    items.push({name: text(item.name, 40), qty: item.qty, options, dishId:item.dishId});
  }
  return {date, time, note: text(body.note, 500), items};
}

export function createWorker(assets, {groups, stock}) {
  const stockById = Object.fromEntries(stock.map(dish=>[dish.id,dish.name]));
  const stockByName = Object.fromEntries(stock.map(dish=>[dish.name,dish.id]));
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/')) {
        if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, {status: 405});
        const asset = assets[url.pathname === '/' ? '/index.html' : url.pathname];
        if (!asset || !Object.hasOwn(assets, url.pathname === '/' ? '/index.html' : url.pathname)) return new Response('页面不存在', {status: 404});
        const [type, content] = asset;
        return new Response(request.method === 'HEAD' ? null : content, {headers: {
          'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
          'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache'
        }});
      }
      if (url.pathname === '/api/push') {
        const account = request.headers.get('oai-authenticated-user-id') || (env.LOCAL_PREVIEW ? 'local-preview' : '');
        if (!account) return error('请先登录',401);
        if (!env.TABLE_PUSH_PUBLIC_KEY || !env.TABLE_PUSH_PRIVATE_KEY) return error('推送暂不可用',503);
        if (request.method==='GET') return json({publicKey:env.TABLE_PUSH_PUBLIC_KEY});
        if (request.method!=='POST') return error('不支持该操作',405);
        if (request.headers.get('origin')!==url.origin) return error('请求来源无效',403);
        if (!request.headers.get('content-type')?.startsWith('application/json')) return error('请求格式无效');
        try {
          const raw=await request.text();
          if (raw.length>4096) return error('订阅内容太长',413);
          let body;
          try { body=JSON.parse(raw); } catch { return error('请求格式无效'); }
          const sub=cleanSubscription(body?.subscription);
          if (!sub) return error('这台设备的推送服务暂不支持');
          if (body.action==='disable') {
            await env.DB.prepare('DELETE FROM table_push_devices WHERE endpoint = ? AND account_id = ?').bind(sub.endpoint,account).run();
            return json({ok:true});
          }
          if (body.action==='enable') {
            const result=await env.DB.prepare(`INSERT INTO table_push_devices(endpoint, account_id, p256dh, auth)
              SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM table_push_devices WHERE account_id = ?) < 5
              OR EXISTS (SELECT 1 FROM table_push_devices WHERE endpoint = ? AND account_id = ?)
              ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth
              WHERE table_push_devices.account_id=excluded.account_id`).bind(sub.endpoint,account,sub.p256dh,sub.auth,account,sub.endpoint,account).run();
            return result.meta.changes ? json({ok:true}) : error('不能登记此设备，或此账号已有 5 台提醒设备',409);
          }
          if (body.action==='test') {
            const now=Math.floor(Date.now()/1000);
            const row=await env.DB.prepare(`UPDATE table_push_devices SET tested_at = ?
              WHERE endpoint = ? AND account_id = ? AND tested_at <= ?
              RETURNING endpoint, p256dh, auth`).bind(now,sub.endpoint,account,now-45).first();
            if (!row) return error('先开启提醒；测试提醒每 45 秒可发一次',429);
            const status=await sendPush(row,env,url.origin,'test');
            return status>=200 && status<300 ? json({ok:true}) : error('推送未被接收，请尝试关闭后重新开启提醒',502);
          }
          return error('不支持该操作',400);
        } catch { return error('推送暂不可用，请稍后再试',503); }
      }
      if (url.pathname !== '/api/table') return error('页面不存在', 404);
      if (!env.LOCAL_PREVIEW && !request.headers.get('oai-authenticated-user-id')) return error('请先登录再访问果果的小餐桌', 401);
      try {
        if (request.method === 'GET') {
          const {results} = await env.DB.prepare(
            `SELECT id, kind, data, done, created FROM entries
              UNION ALL
             SELECT dish_id, 'visibility', '{}', hidden, '' FROM menu_visibility WHERE hidden = 1
             ORDER BY created DESC, id DESC`
          ).all();
          return json(results.map(({data, ...row}) => ({...row, ...JSON.parse(data)})));
        }
        if (request.method !== 'POST') return error('不支持该操作', 405);
        if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return error('请求来源无效', 403);
        if (!request.headers.get('content-type')?.startsWith('application/json')) return error('请求格式无效');
        const raw = await request.text();
        if (raw.length > 30000) return error('提交内容太长', 413);
        let body;
        try { body = JSON.parse(raw); } catch { return error('请求格式无效'); }
        if (!body || typeof body !== 'object') return error('请求格式无效');
        if (body.action === 'visibility') {
          if (typeof body.hidden !== 'boolean' || typeof body.id !== 'string' || !menuIdPattern.test(body.id)) {
            return error('菜单状态无效');
          }
          const result = await env.DB.prepare(
            `INSERT INTO menu_visibility (dish_id, hidden)
             SELECT ?, ? WHERE ? = 1 OR EXISTS (SELECT 1 FROM entries WHERE id = ? AND kind = 'dish')
             ON CONFLICT(dish_id) DO UPDATE SET hidden = excluded.hidden`
          ).bind(body.id,Number(body.hidden),Number(Object.hasOwn(stockById,body.id)),body.id).run();
          return result.meta.changes ? json({ok:true}) : error('找不到这道菜',404);
        }
        if (body.action === 'status') {
          if (typeof body.done !== 'boolean' || !/^[0-9a-f-]{36}$/.test(body.id ?? '')) return error('状态无效');
          const result = await env.DB.prepare("UPDATE entries SET done = ? WHERE id = ? AND kind IN ('task', 'order')")
            .bind(Number(body.done), body.id).run();
          return result.meta.changes ? json({ok: true}) : error('找不到这条记录', 404);
        }
        if (!['dish', 'task', 'order'].includes(body.kind)) return error('记录类型无效');
        const data = clean(body.kind, body, groups);
        if (!data) return error(body.kind === 'order' ? '请检查餐盘，预约时间需晚于现在' : '请检查名称、分类和配图链接');
        if (typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/.test(body.id)) return error('记录编号无效');
        const args = [body.id, body.kind, JSON.stringify(data), new Date().toISOString()];
        let created = false;
        if (body.kind === 'order') {
          const requested = data.items.map(({name,dishId})=>{
            const id = dishId || (Object.hasOwn(stockByName,name) ? stockByName[name] : null);
            return {id,name,stock:!!id && Object.hasOwn(stockById,id)};
          });
          const result = await env.DB.prepare(
            `INSERT INTO entries (id, kind, data, created)
             SELECT ?, ?, ?, ?
             WHERE NOT EXISTS (
               SELECT 1 FROM json_each(?) AS request
               WHERE (
                 json_extract(request.value, '$.stock') = 1
                 AND EXISTS (
                   SELECT 1 FROM menu_visibility
                   WHERE dish_id = json_extract(request.value, '$.id') AND hidden = 1
                 )
               ) OR (
                 json_extract(request.value, '$.stock') = 0
                 AND NOT EXISTS (
                   SELECT 1 FROM entries AS dish
                   LEFT JOIN menu_visibility AS visibility ON visibility.dish_id = dish.id
                   WHERE dish.kind = 'dish' AND COALESCE(visibility.hidden,0) = 0
                   AND (
                     dish.id = json_extract(request.value, '$.id')
                     OR (json_extract(request.value, '$.id') IS NULL
                         AND json_extract(dish.data, '$.name') = json_extract(request.value, '$.name'))
                   )
                 )
               )
             )
             ON CONFLICT(id) DO NOTHING`
          ).bind(...args,JSON.stringify(requested)).run();
          created = Boolean(result.meta.changes);
          if (!created) {
            const existing = await env.DB.prepare("SELECT id FROM entries WHERE id = ? AND kind = 'order'").bind(body.id).first();
            if (!existing) return error('餐盘里有菜品已下架，请刷新菜单后再点餐',409);
          }
        } else {
          const result=await env.DB.prepare('INSERT INTO entries (id, kind, data, created) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
            .bind(...args).run();
          created=Boolean(result.meta.changes);
        }
        if (created && (body.kind==='order' || body.kind==='task') && ctx && env.TABLE_PUSH_PRIVATE_KEY && env.TABLE_PUSH_PUBLIC_KEY) {
          ctx.waitUntil((async ()=>{
            const {results}=await env.DB.prepare('SELECT endpoint, p256dh, auth FROM table_push_devices LIMIT 12').all();
            await Promise.allSettled(results.map(async row=>{
              const status=await sendPush(row,env,url.origin,body.kind);
              if (status===404 || status===410) await env.DB.prepare('DELETE FROM table_push_devices WHERE endpoint = ? AND p256dh = ?').bind(row.endpoint,row.p256dh).run();
            }));
          })().catch(()=>{}));
        }
        return json({id: body.id}, 201);
      } catch (err) {
        console.error('Table request failed', err.message);
        return error('小餐桌暂时连不上，请稍后重试', 503);
      }
    }
  };
}

const eventsByRole = {owner: ['newOrder', 'newTask'], guest: ['orderDone', 'taskDone']};
const limits = {thing: 20, phrase: 5, name: 10, character_string: 32, date: 20, time: 20};
const labels = {newOrder: '新点餐', newTask: '新任务', orderDone: '点餐已完成', taskDone: '任务已完成'};

function formatTime(value, includeTime) {
  const [date, time] = value.split(' ');
  const [year, month, day] = date.split('-').map(Number);
  return `${year}年${month}月${day}日${includeTime ? ` ${time}` : ''}`;
}

function createNotifications(send, settings = {}) {
  const templates = {};
  for (const event of Object.keys(labels)) {
    const config = settings[event];
    if (!config || typeof config.templateId !== 'string' || !config.templateId || !config.fields) continue;
    const fields = Object.entries(config.fields);
    if (fields.length && fields.every(([key, value]) =>
      Object.hasOwn(limits, key.replace(/\d+$/, '')) && /\d$/.test(key) &&
      ['title', 'status', 'time', 'scheduled', 'number', 'name'].includes(value))) {
      templates[event] = {templateId: config.templateId, fields};
    }
  }

  function subscriptions(role) {
    return Object.fromEntries(eventsByRole[role]
      .filter(event => templates[event]).map(event => [event, templates[event].templateId]));
  }

  async function deliver({event, openid, id, record}) {
    const config = templates[event];
    if (!config || !openid) return;
    const now = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
    const values = {
      title: record.title || record.items?.map(item => item.name).join('、') || labels[event],
      status: labels[event], time: now, scheduled: record.date && record.time ? `${record.date} ${record.time}` : now,
      number: id, name: event.startsWith('new') ? '果果' : '主厨'
    };
    const data = Object.fromEntries(config.fields.map(([field, source]) => {
      const type = field.replace(/\d+$/, '');
      const value = values[source].replace(/[\r\n]/g, ' ');
      const formatted = (type === 'time' || type === 'date') && (source === 'time' || source === 'scheduled')
        ? formatTime(value, type === 'time') : value;
      return [field, {value: Array.from(formatted).slice(0, limits[type]).join('')}];
    }));
    try {
      const result = await send({
        touser: openid, templateId: config.templateId, data,
        page: 'pages/table/index', miniprogramState: settings.state || 'trial'
      });
      if (result?.errCode) console.warn('guoguo-subscription:', event, result.errCode);
    } catch (error) {
      console.warn('guoguo-subscription:', event, error.errCode || error.code || error.name);
    }
  }

  return {subscriptions, deliver};
}

module.exports = {createNotifications};

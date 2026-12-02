const cloud = require('wx-server-sdk');
const {createHandler} = require('./table');
const {createNotifications} = require('./notifications');
const {catalog, groups} = require('./menu.json');

cloud.init({env: cloud.DYNAMIC_CURRENT_ENV});
let subscriptions;
try {
  subscriptions = require('./subscriptions.local.json');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}
const notifications = createNotifications(message => cloud.openapi.subscribeMessage.send(message), subscriptions);
const handle = createHandler(cloud.database(), catalog, groups, notifications);

exports.main = async event => {
  const {APPID, OPENID, SOURCE} = cloud.getWXContext();
  if (SOURCE !== 'wx_client') return {ok: false, code: 'FORBIDDEN', message: '请在微信小程序内打开'};
  return handle(event, {appid: APPID, openid: OPENID});
};

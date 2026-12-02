const {envId} = require('./config');

App({
  globalData: { envId },
  onLaunch() {
    if (envId && wx.cloud) wx.cloud.init({env: envId});
    if (wx.getUpdateManager) {
      this.updateManager = wx.getUpdateManager();
      this.updateManager.onUpdateReady(() => {
        this.globalData.updateReady = true;
        this.globalData.onUpdateStatus?.({updateReady:true});
      });
      this.updateManager.onUpdateFailed(() => {
        this.globalData.updateFailed = true;
        this.globalData.onUpdateStatus?.({updateFailed:true});
      });
    }
  }
});

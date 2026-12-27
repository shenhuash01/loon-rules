// 申公社（上海工会）每日自动签到 + 阅读有赏
// http-request 模式：打开申公社时自动抓取 token 存本地
// cron 模式：8:00 触发，随机延迟 0~30 分钟后签到，再读 3 篇未读文章
const KEY = "sgs_token";
const BASE = "https://fwdt.shszgh.cn/fwdt-wechat-xc/api";
if (typeof $request !== "undefined" && $request && $request.url && $request.headers) {
  const h = $request.headers;
  const token = h.token || h.Token || h.TOKEN;
  if (token && $persistentStore.read(KEY) !== token) {
    $persistentStore.write(token, KEY);
    $notification.post("申公社签到", "token 已更新", "每日自动签到将使用新 token");
  }
  $done({});
} else {
  const delay = (typeof $argument !== "undefined" && $argument === "now") ? 0 : Math.floor(Math.random() * 30 * 60 * 1000);
  setTimeout(sign, delay);
}
function sign() {
  const token = $persistentStore.read(KEY);
  if (!token) {
    $notification.post("申公社签到", "还没有 token", "请先打开一次申公社小程序");
    $done(); return;
  }
  $httpClient.get({ url: BASE + "/integral/sign?_t=" + Date.now(), headers: { token: token } }, function (error, response, data) {
    let msg = error ? String(error) : data;
    try { const j=JSON.parse(data); msg = j.msg || j.message || msg; } catch (e) {}
    if (!error && (msg.indexOf("成功") >= 0 || msg.indexOf("已签") >= 0 || msg.indexOf("已经签到") >= 0)) {
      readReward(token, msg);
    } else {
      $notification.post("申公社签到", "可能 token 失效：" + msg, "请打开一次申公社刷新 token");
      $done();
    }
  });
}
function readReward(token, signMsg) {
  $httpClient.post({
    url: BASE + "/readReward/page",
    headers: { token: token, "Content-Type": "application/json" },
    body: JSON.stringify({ size: 10, current: 1 })
  }, function (error, response, data) {
    let ids = [];
    try {
      const records = JSON.parse(data).data.records || [];
      ids = records.filter(r => !r.isRead).slice(0, 3).map(r => r.id);
    } catch (e) {}
    if (!ids.length) { browseHot(token, signMsg, "阅读有赏：没有未读"); return; }
    let done = 0;
    ids.forEach(function (id, i) {
      setTimeout(function () {
        $httpClient.post({
          url: BASE + "/readReward/read",
          headers: { token: token, "Content-Type": "application/json" },
          body: JSON.stringify({ mediaId: id })
        }, function () {
          done++;
          if (done === ids.length) {
            browseHot(token, signMsg, "阅读有赏：已读 " + done + " 篇");
          }
        });
      }, i * 5000);
    });
  });
}

function browseHot(token, signMsg, readMsg) {
  $httpClient.get({ url: BASE + "/home/management/show", headers: { token: token } }, function (error, response, data) {
    let item = null;
    try {
      const list = JSON.parse(data).data.modularList || [];
      const hot = list.filter(m => m.modularName === "热门推荐")[0] || list[0];
      item = hot && hot.dataList && hot.dataList[0];
    } catch (e) {}
    if (!item) {
      $notification.post("申公社签到", signMsg, readMsg + "；浏览热门：没拿到列表");
      $done(); return;
    }
    $httpClient.post({
      url: BASE + "/home/modularCount",
      headers: { token: token, "Content-Type": "application/json" },
      body: JSON.stringify({ modularId: item.id, modularType: 2, modularName: item.title })
    }, function (e2, r2, d2) {
      let ok = false;
      try { ok = JSON.parse(d2).success; } catch (e) {}
      $notification.post("申公社签到", signMsg, readMsg + "；浏览热门：" + (ok ? "已点「" + item.title + "」" : "失败"));
      $done();
    });
  });
}

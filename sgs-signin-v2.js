
function barkPush(title, body) {
  try {
    var k = $persistentStore.read("bark_key");
    if (!k) return;
    var url = "http://100.99.92.57:18080/" + k + "/" + encodeURIComponent(title) + "/" + encodeURIComponent(body || "");
    $httpClient.get(url, function () {});
  } catch (e) {}
}
function notify2(t, s, b) { $notification.post(t, s, b); barkPush(t, (s || "") + (b ? " " + b : "")); }
// 申公社（上海工会）每日自动签到 + 阅读有赏 + 浏览热门
// http-request 模式：打开申公社时抓取 token；抓到新 token 且今天还没跑完，立即签到+阅读+浏览。
// 不再定时运行。token 只有 1 小时有效期，打开申公社刷新 token 后当场补跑。
// 手动触发：argument="now" 强制立即跑一轮（不管今天跑没跑过）。
const KEY = "sgs_token";
const DONE_KEY = "sgs_done_date";
const FAIL_KEY = "sgs_fail_date";
const BASE = "https://fwdt.shszgh.cn/fwdt-wechat-xc/api";

function today() {
  const d = new Date();
  const p = function (n) { return (n < 10 ? "0" : "") + n; };
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
function tokenExp(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).exp || 0;
  } catch (e) { return 0; }
}

if (typeof $request !== "undefined" && $request && $request.url && $request.headers) {
  const h = $request.headers;
  const token = h.token || h.Token || h.TOKEN;
  const isNew = token && $persistentStore.read(KEY) !== token;
  if (isNew) $persistentStore.write(token, KEY);
  // 抓到新 token 且今天还没完成：当场跑一轮（签到请求本身也会经过这里，
  // 但 token 已存、不是新 token，不会重复触发）
  if (isNew && $persistentStore.read(DONE_KEY) !== today()) {
    sign(false);
  } else {
    $done({});
  }
} else if (typeof $argument !== "undefined" && $argument === "now") {
  sign(true);
} else {
  $done();
}

function sign(force) {
  const token = $persistentStore.read(KEY);
  if (!token) {
    if (force) notify2("申公社签到", "还没有 token", "请先打开一次申公社");
    $done({}); return;
  }
  $httpClient.get({ url: BASE + "/integral/sign?_t=" + Date.now(), headers: { token: token } }, function (error, response, data) {
    let msg = error ? String(error) : data;
    try { const j = JSON.parse(data); msg = j.msg || j.message || msg; } catch (e) {}
    if (!error && (msg.indexOf("成功") >= 0 || msg.indexOf("已签") >= 0 || msg.indexOf("已经签到") >= 0)) {
      readReward(token, msg);
    } else {
      if (force || $persistentStore.read(FAIL_KEY) !== today() + "|" + tokenExp(token)) {
        $persistentStore.write(today() + "|" + tokenExp(token), FAIL_KEY);
        notify2("申公社签到", "签到失败：" + msg, "重新打开一次申公社刷新 token 后会自动补跑");
      }
      $done({});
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
function finish(signMsg, readMsg, hotMsg) {
  $persistentStore.write(today(), DONE_KEY);
  notify2("申公社签到", signMsg, readMsg + "；浏览热门：" + hotMsg);
  $done({});
}
function browseHot(token, signMsg, readMsg) {
  $httpClient.get({ url: BASE + "/home/management/show", headers: { token: token } }, function (error, response, data) {
    let item = null;
    try {
      const list = JSON.parse(data).data.modularList || [];
      const hot = list.filter(m => m.modularName === "热门推荐")[0] || list[0];
      item = hot && hot.dataList && hot.dataList[0];
    } catch (e) {}
    if (!item) { finish(signMsg, readMsg, "没拿到列表"); return; }
    $httpClient.post({
      url: BASE + "/home/modularCount",
      headers: { token: token, "Content-Type": "application/json" },
      body: JSON.stringify({ modularId: item.id, modularType: 2, modularName: item.title })
    }, function (e2, r2, d2) {
      let ok = false;
      try { ok = JSON.parse(d2).success; } catch (e) {}
      finish(signMsg, readMsg, ok ? "已点「" + item.title + "」" : "失败");
    });
  });
}

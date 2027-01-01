// ks-duck.js — 快手极速版招财鸭集鸭蛋 (Loon cron)
// 按 yang7758258/ohhh_QL-Script ks_duck_signin.js 的接口移植（去掉 Playwright 页面点击部分）：
// 签到 / 收饲料仓 / 领饲料雨 / 状态查询。Cookie 在插件参数里填，只存手机本地。
// 喂食接口待捕获学习补齐。结果经自建 Bark 推送。
var API = "https://nebula.kuaishou.com/rest/n/encourage/game/luckyDuck/";
var lines = [];
function log(s) { lines.push(String(s)); console.log(String(s)); }
function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function parseArgument() {
  var arg = typeof $argument !== "undefined" ? $argument : "";
  if (Array.isArray(arg)) return { cookie: arg[0] };
  if (arg && typeof arg === "object") return arg;
  return { cookie: String(arg || "") };
}
var cookie = String(parseArgument().cookie || "").trim();
if (!cookie) {
  var captured = readJSON("ks-auth") || {};
  cookie = String((captured.headers || {}).cookie || "").trim();
}
// 网页版 Cookie 纠偏：kpn 改为 nebula 渠道
cookie = cookie.replace(/kpn=[^;]*/i, "kpn=KUAISHOU_NEBULA");
var headers = {
  "Content-Type": "application/json",
  "User-Agent": "Mozilla/5.0 (iPad; CPU OS 16_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ksNebula/14.10.30.4489",
  "Referer": "https://nebula.kuaishou.com/games/lucky-duck/home?layoutType=4&source=TASK",
  "Cookie": cookie,
  "X-KS-Auto": "1"
};
function req(path, method, body) {
  return new Promise(function (resolve) {
    var fn = method === "GET" ? $httpClient.get : $httpClient.post;
    fn({ url: API + path, headers: headers, body: body || "", timeout: 20000 },
      function (err, resp, data) {
        var j = null;
        try { j = JSON.parse(data || "{}"); } catch (e) {}
        resolve({ err: err, status: resp && resp.status, json: j, data: data || "" });
      });
  });
}
var barkPending = 0, doneRequested = false;
function finishDone() {
  if (barkPending > 0) { doneRequested = true; setTimeout(function () { $done({}); }, 6000); return; }
  $done({});
}
function notify(title, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, "", body); return; }
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(body) + "?group=" + encodeURIComponent("快手极速版") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, "", body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  if (!cookie) {
    notify("招财鸭 ⚠️", "未填 Cookie（在插件参数里填 nebula 请求的完整 Cookie）");
    finishDone();
    return;
  }
  req("signIn/report", "POST", "{}").then(function (sign) {
    var sj = sign.json || {};
    if (sj.result === 1) log("签到：成功 +" + ((sj.data && sj.data.amount) || 0));
    else if (sj.result === 102802) log("签到：今天已签到");
    else log("签到：失败 " + (sj.error_msg || sj.result || sign.status || sign.err || ""));
    return req("feedGranaryInfo", "GET");
  }).then(function (g) {
    var gd = (g.json && g.json.data) || {};
    if (gd.fodderAmount > 0) {
      var left = Math.max(0, (gd.produceTotalTime || 0) - (gd.produceCostTime || 0));
      if (left <= 0) {
        return req("collectFeed", "POST", JSON.stringify({ source: "granaryReward" })).then(function (c) {
          var cj = c.json || {};
          log(cj.result === 1 ? "饲料仓：收 +" + gd.fodderAmount : "饲料仓：" + (cj.error_msg || cj.result));
        });
      }
      log("饲料仓：还需 " + Math.ceil(left / 60000) + " 分钟产满（" + gd.fodderAmount + " 粒）");
    }
    return null;
  }).then(function () {
    return req("feedRain", "GET");
  }).then(function (rj) {
    var fr = ((rj.json && rj.json.data) || {}).feedRain || {};
    if (fr.status && fr.pkgAmount > 0) {
      return req("collectFeedRain", "POST", "{}").then(function (hit) {
        var hj = hit.json || {};
        log(hj.result === 1 ? "饲料雨：领 +" + (fr.pkgAmount * (fr.feedAmountPerPkg || 15))
          : "饲料雨：" + (hj.error_msg || hj.result));
      });
    }
    if (fr.startTime) {
      var st = new Date(fr.startTime);
      log("饲料雨：" + (st.getMonth() + 1) + "/" + st.getDate() + " " +
        String(st.getHours()).padStart(2, "0") + ":" + String(st.getMinutes()).padStart(2, "0") +
        " 开，" + fr.pkgAmount + " 包");
    }
    return null;
  }).then(function () {
    return req("statusRefresh", "GET");
  }).then(function (fin) {
    var fd = (fin.json && fin.json.data) || {};
    if (fd.feedAmount !== undefined)
      log("状态：饲料 " + fd.feedAmount + " | 蛋 " + fd.eggAmount +
        " | 心情 " + fd.activeness + "/100 | 可喂 " + fd.awardFeedingRemainingTimes);
    notify(lines.some(function (l) { return /失败/.test(l); }) ? "招财鸭 ⚠️" : "招财鸭 ✅",
      lines.join("\n"));
    finishDone();
  }).catch(function (e) {
    notify("招财鸭 ⚠️", "失败：" + e.message + (lines.length ? "\n" + lines.join("\n") : ""));
    finishDone();
  });
}
try { main(); } catch (e) { $done({}); }

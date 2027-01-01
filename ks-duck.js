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
var capturedAuth = readJSON("ks-auth-nebula_kuaishou_com") || readJSON("ks-auth") || {};
var headers = {};
Object.keys(capturedAuth.headers || {}).forEach(function (k) { headers[k] = capturedAuth.headers[k]; });
if (!headers.cookie && cookie) headers.cookie = cookie;
if (!headers["content-type"]) headers["content-type"] = "application/json";
headers["x-ks-auto"] = "1";
function req(path, method, body) {
  return new Promise(function (resolve) {
    var fn = method === "GET" ? $httpClient.get : $httpClient.post;
    var url = path.indexOf("http") === 0 ? path : API + path;
    fn({ url: url, headers: headers, body: body || "", timeout: 20000 },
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
  var templates = readJSON("ks-templates") || [];
  var signTpl = templates.filter(function (t) { return /luckyDuck\/signIn\/report/.test(t.url); })[0];
  var signReq = signTpl
    ? req(signTpl.url + (signTpl.query ? "?" + signTpl.query : ""), "POST", signTpl.body || "{}")
    : req("signIn/report", "POST", "{}");
  signReq.then(function (sign) {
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
  }).then(function (st) {
    var d = (st.json && st.json.data) || {};
    var feedTpl = (readJSON("ks-templates") || [])
      .filter(function (t) { return t.kind === "feed"; })[0];
    var feedUrl = feedTpl ? feedTpl.url + (feedTpl.query ? "?" + feedTpl.query : "") : "feed";
    var fed = 0;
    function feedOnce() {
      if (d.awardFeedingRemainingTimes <= 0 || d.feedAmount < 100 || fed >= 8) {
        if (fed) log("喂食：成功 " + fed + " 次");
        return Promise.resolve();
      }
      return req(feedUrl, "GET").then(function (fr) {
        var fj = fr.json || {};
        if (fj.result !== 1) { log("喂食：失败 " + (fj.error_msg || fj.result || fr.status)); return null; }
        fed++;
        return req("statusRefresh", "GET").then(function (st2) {
          d = (st2.json && st2.json.data) || d;
          return feedOnce();
        });
      });
    }
    return feedOnce();
  }).then(function () {
    // 赚饲料任务：领已完成任务奖励
    var rewardTpls = (readJSON("ks-templates") || [])
      .filter(function (t) { return /luckyDuck\/taskReward/.test(t.url); });
    if (!rewardTpls.length) return null;
    return req("getTaskList", "GET").then(function (tl) {
      var tasks = ((tl.json && tl.json.data) || {}).tasks || [];
      var claimable = tasks.filter(function (t) {
        return t.prizeCount > 0 && t.completedAmount >= t.completeConditionAmount &&
          t.taskStatus !== "TASK_COMPLETED";
      });
      var claimed = [];
      function claimNext(idx) {
        if (idx >= claimable.length) {
          if (claimed.length) log("任务奖励：" + claimed.join("、"));
          return Promise.resolve();
        }
        var task = claimable[idx];
        var tpl = rewardTpls.filter(function (t) {
          try { return JSON.parse(t.body || "{}").taskId === task.taskId; } catch (e) { return false; }
        })[0];
        if (!tpl) { claimed.push(task.title + " 待手动领一次学模板"); return claimNext(idx + 1); }
        return req(tpl.url + (tpl.query ? "?" + tpl.query : ""), "POST", tpl.body).then(function (cr) {
          var cj = cr.json || {};
          claimed.push(task.title + (cj.result === 1 ? " +" + task.prizeCount : " 失败" + (cj.error_msg || cj.result)));
          return claimNext(idx + 1);
        });
      }
      return claimNext(0);
    });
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

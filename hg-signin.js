// hg-signin.js — 红果定时签到 + 宝箱领取 (Loon cron)
// 每天 08:10 签到+领宝箱；12:12/16:12/20:12 只试领宝箱。
// 用 hg-capture.js 学到的接口模板 + 手机本地登录态 hg-auth 调用，
// 结果存 hg-last-result 并弹通知。没学到模板时只在早间提醒手动领一次。

function notify(title, body) {
  if (typeof $notification !== "undefined") $notification.post("红果签到", title, body);
}
function readJSON(key) {
  try {
    return JSON.parse($persistentStore.read(key) || "null");
  } catch (e) {
    return null;
  }
}
function callTemplate(tpl, auth, cb) {
  var headers = {};
  if (auth && auth.headers) for (var n in auth.headers) headers[n] = auth.headers[n];
  headers["x-hg-auto"] = "1";
  var opts = { url: tpl.url, headers: headers, timeout: 20 };
  if (tpl.body) opts.body = tpl.body;
  var fn = tpl.method === "POST" ? $httpClient.post : $httpClient.get;
  fn(opts, function (err, resp, data) {
    var status = resp && resp.status ? resp.status : 0;
    var msg = "";
    try {
      var obj = JSON.parse(data || "{}");
      msg = obj.message || obj.msg || obj.err_msg || "";
      var coins =
        obj.coin || obj.coins || obj.gold || obj.amount ||
        (obj.data && (obj.data.coin || obj.data.coins || obj.data.gold || obj.data.amount));
      if (coins) msg = (msg ? msg + "，" : "") + "金币 +" + coins;
    } catch (e) {}
    cb(err, status, msg);
  });
}

var hour = new Date().getHours();
var auth = readJSON("hg-auth");
var signinTpl = readJSON("hg-signin-template");
var chestTpl = readJSON("hg-chest-template");
var jobs = [];
if (hour < 12) jobs.push({ kind: "signin", label: "签到", tpl: signinTpl });
jobs.push({ kind: "chest", label: "宝箱", tpl: chestTpl });

var results = {};
var pending = 0;
function finish() {
  if (--pending > 0) return;
  $persistentStore.write(JSON.stringify({ ts: Date.now(), results: results }), "hg-last-result");
  var lines = [];
  for (var k in results) lines.push(results[k]);
  if (lines.length) notify(hour < 12 ? "今日结果" : "宝箱结果", lines.join("；"));
  $done({});
}

jobs.forEach(function (job) {
  pending++;
  if (!job.tpl) {
    if (hour < 12) results[job.kind] = job.label + "未学到接口，请在 App 手动" + (job.kind === "chest" ? "领一次宝箱" : "签到一次");
    finish();
    return;
  }
  callTemplate(job.tpl, auth, function (err, status, msg) {
    if (err || status !== 200) {
      results[job.kind] = job.label + "失败（" + (err || status) + "）" + (msg ? "：" + msg : "");
    } else {
      results[job.kind] = job.label + "成功" + (msg ? "：" + msg : "");
    }
    finish();
  });
});
if (pending === 0) $done({});

// ks-signin.js — 快手极速版任务 (Loon cron，每天多次)
// 重放捕获学到的签到/宝箱/广告接口模板，登录态只存手机本地，结果 Bark 推送。
function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
var templates = readJSON("ks-templates") || [];
var auth = readJSON("ks-auth") || {};
var headers = {};
Object.keys(auth.headers || {}).forEach(function (k) { headers[k] = auth.headers[k]; });
headers["X-KS-Auto"] = "1";
var lines = [];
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
var names = { signin: "签到", box: "宝箱", ad: "广告", task: "任务" };
var jobs = templates.slice();
var i = 0;
function next() {
  if (i >= jobs.length) {
    notify(lines.some(function (l) { return /失败/.test(l); }) ? "快手极速版 ⚠️" : "快手极速版 ✅",
      lines.join("\n") || "未学到接口");
    finishDone();
    return;
  }
  var job = jobs[i++];
  var url = job.url + (job.query ? "?" + job.query : "");
  var fn = job.method === "GET" ? $httpClient.get : $httpClient.post;
  fn({ url: url, headers: headers, body: job.body || "", timeout: 20000 }, function (err, resp, data) {
    var status = resp && resp.status;
    var msg = "";
    try { var j = JSON.parse(data || "{}"); msg = j.message || j.msg || j.error_msg || ""; } catch (e) {}
    lines.push((names[job.kind] || job.kind) + "：" + (err ? "失败 " + err :
      status === 200 ? "完成" + (msg ? " " + msg : "") : "失败 HTTP " + status));
    next();
  });
}
if (!templates.length) {
  notify("快手极速版 ⚠️", "未学到接口：打开快手极速版手动签到/开宝箱/看广告一次");
  finishDone();
} else next();

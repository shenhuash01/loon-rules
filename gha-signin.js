// gha-signin.js — 广汽本田每日签到+日常任务 (Loon cron，每天 08:20)
// 重放捕获学习到的签到/任务接口模板；未学到绝不猜测调用。
// 结果经自建 Bark 推送（配置读手机本地 yfd-bark），失败回退本地通知。
var barkPending = 0, doneRequested = false;
function finishDone() {
  if (barkPending > 0) { doneRequested = true; setTimeout(function () { $done({}); }, 6000); return; }
  $done({});
}
function readJSON(key) {
  try { var raw = $persistentStore.read(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function notify(title, subtitle, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, subtitle, body); return; }
  var text = subtitle + (body ? "，" + body : "");
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(text) + "?group=" + encodeURIComponent("广汽本田") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var templates = readJSON("gha-templates") || [];
  var auth = readJSON("gha-auth");
  if (!templates.length || !auth || !auth.headers) {
    notify("广汽本田签到", "还没学到接口", "打开广汽本田 App 手动签到、做一次日常任务即可学接口");
    finishDone(); return;
  }
  var headers = {};
  for (var h in auth.headers) headers[h] = auth.headers[h];
  headers["X-GHA-Auto"] = "1";
  var results = [], i = 0;
  function next() {
    if (i >= templates.length) {
      var ok = results.filter(function (r) { return r.status === 200; }).length;
      notify("广汽本田签到", "签到/任务完成 " + ok + "/" + results.length,
        results.map(function (r) { return (r.kind === "signin" ? "签到" : "任务") + " HTTP " + r.status; }).join("，"));
      finishDone(); return;
    }
    var t = templates[i++];
    var opt = { url: t.url, headers: headers, timeout: 15000 };
    if (t.method !== "GET") opt.body = t.body || "{}";
    var fn = t.method === "GET" ? $httpClient.get : $httpClient.post;
    fn(opt, function (err, resp) {
      results.push({ kind: t.kind, status: err ? 0 : (resp && resp.status) || 0 });
      next();
    });
  }
  next();
}
try { main(); } catch (e) { $done({}); }

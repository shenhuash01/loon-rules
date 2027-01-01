// yun139-signin.js — 移动云盘每日签到+任务 (Loon cron，每天 08:40)
// 重放学到的签到/任务接口；未学到绝不猜测调用。结果经自建 Bark 推送。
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
  var text = subtitle + (body ? "\n" + body : "");
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(text) + "?group=" + encodeURIComponent("移动云盘") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var templates = (readJSON("yun139-templates") || []).filter(function (t) { return t.kind !== "query"; });
  var auth = readJSON("yun139-auth");
  if (!templates.length || !auth || !auth.headers) {
    notify("移动云盘 ⚠️", "签到：未学到接口", "打开移动云盘签到领云朵页、做一次任务即可学接口");
    finishDone(); return;
  }
  var results = [], i = 0;
  function next() {
    if (i >= templates.length) {
      var sign = results.filter(function (r) { return r.kind === "signin"; });
      var tasks = results.filter(function (r) { return r.kind === "task"; });
      var signOk = sign.length && sign.every(function (r) { return r.ok; });
      var taskOk = tasks.filter(function (r) { return r.ok; }).length;
      var lines = [];
      lines.push("签到：" + (sign.length ? (signOk ? "成功" : "失败") : "未学到，进签到页一次"));
      if (tasks.length) lines.push("任务：" + taskOk + "/" + tasks.length + " 完成");
      var allOk = signOk && taskOk === tasks.length;
      notify("移动云盘" + (allOk ? " ✅" : " ⚠️"), lines[0], lines.slice(1).join("\n"));
      finishDone(); return;
    }
    var t = templates[i++];
    var headers = {};
    var hostAuth = readJSON("yun139-auth-" + t.url.replace(/^https?:\/\//, "").split("/")[0].replace(/[^A-Za-z0-9]/g, "_"));
    var src = hostAuth && hostAuth.headers ? hostAuth.headers : auth.headers;
    for (var h in src) headers[h] = src[h];
    headers["X-Yun139-Auto"] = "1";
    var fn = t.method === "GET" ? $httpClient.get : $httpClient.post;
    var opt = { url: t.url, headers: headers, timeout: 15000 };
    if (t.method !== "GET") opt.body = t.body || "{}";
    fn(opt, function (err, resp, data) {
      var status = err ? 0 : (resp && resp.status) || 0;
      var ok = status === 200;
      try {
        var parsed = JSON.parse(data || "{}");
        if (parsed.success === false) ok = false;
        if (parsed.code !== undefined && parsed.code !== 0 && parsed.code !== 200 && parsed.code !== "0") ok = false;
      } catch (e) {}
      results.push({ kind: t.kind, ok: ok });
      next();
    });
  }
  next();
}
try { main(); } catch (e) { $done({}); }

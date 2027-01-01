// quark-signin.js — 夸克网盘每日签到领空间 (Loon cron，每天 08:30)
// 重放学到的签到接口；未学到绝不猜测调用。结果经自建 Bark 推送。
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
    encodeURIComponent(text) + "?group=" + encodeURIComponent("夸克网盘") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var tpl = readJSON("quark-reward-template");
  var auth = readJSON("quark-auth");
  if (!tpl || !auth || !auth.headers) {
    notify("夸克网盘 ⚠️", "签到：未学到接口", "打开夸克网盘签到/领空间页一次即可学接口");
    finishDone(); return;
  }
  var headers = {};
  for (var h in auth.headers) headers[h] = auth.headers[h];
  headers["X-Quark-Auto"] = "1";
  var opt = { url: tpl.url, headers: headers, timeout: 15000 };
  if (tpl.method !== "GET") opt.body = tpl.body || "{}";
  var fn = tpl.method === "GET" ? $httpClient.get : $httpClient.post;
  fn(opt, function (err, resp, data) {
    var status = err ? 0 : (resp && resp.status) || 0;
    var ok = status === 200, detail = "";
    try {
      var parsed = JSON.parse(data || "{}");
      if (parsed.code !== undefined && parsed.code !== 0 && parsed.code !== 200) ok = false;
      if (parsed.status !== undefined && parsed.status !== 200) ok = false;
      detail = parsed.message || parsed.msg || "";
      var d = parsed.data || {};
      var reward = d.reward || d.capacity || d.space || d.growth || "";
      if (reward) detail = (detail ? detail + "，" : "") + "奖励 " + reward;
    } catch (e) {}
    notify("夸克网盘" + (ok ? " ✅" : " ⚠️"),
      "签到：" + (ok ? "成功" : "失败" + (detail ? "（" + detail + "）" : "")),
      ok && detail ? detail : "");
    finishDone();
  });
}
try { main(); } catch (e) { $done({}); }

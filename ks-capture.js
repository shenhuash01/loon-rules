// ks-capture.js — 快手极速版捕获学习 (Loon http-request)
// 打开快手极速版做签到/开宝箱/看广告任务，脚本记录请求路径并学习任务接口模板，
// 登录态与模板只存手机本地，不外传。学到任务接口时弹通知。
var url = ($request && $request.url) || "";
var method = ($request && $request.method) || "GET";
if (($request.headers || {})["X-KS-Auto"]) { $done({}); }
else {
  var host = (url.match(/^https?:\/\/([^\/]+)/) || [])[1] || "";
  var path = url.replace(/^https?:\/\/[^\/]+/, "").split("?")[0];
  var query = url.split("?")[1] || "";
  var body = $request.body || "";
  function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  // 诊断：最近请求路径（仅域名+路径+方法，不含 query/凭据）
  var recent = readJSON("ks-recent-paths") || [];
  var sig = method + " " + host + path;
  if (recent.indexOf(sig) < 0) {
    recent.push(sig);
    $persistentStore.write(JSON.stringify(recent.slice(-80)), "ks-recent-paths");
  }
  // 登录态：保存 headers（只存手机本地）
  var headers = {};
  var src = $request.headers || {};
  Object.keys(src).forEach(function (k) { headers[k.toLowerCase()] = src[k]; });
  if (headers.cookie || headers.authorization) {
    var prevAuth = readJSON("ks-auth-" + host.replace(/[^a-z0-9]/gi, "_")) || {};
    var merged = {};
    Object.keys(prevAuth.headers || {}).forEach(function (k) { merged[k] = prevAuth.headers[k]; });
    Object.keys(headers).forEach(function (k) { if (headers[k]) merged[k] = headers[k]; });
    $persistentStore.write(JSON.stringify({ headers: merged, ts: Date.now() }),
      "ks-auth-" + host.replace(/[^a-z0-9]/gi, "_"));
    $persistentStore.write(JSON.stringify({ headers: merged, ts: Date.now() }), "ks-auth");
  }
  // 任务接口识别
  var p = path.toLowerCase();
  var kind = null;
  if (/uniontask\/dish\/report/.test(p)) kind = "dish";
  else if (/uniontask\/reward/.test(p)) kind = "wake";
  else if (/sign|checkin|check_in/.test(p)) kind = "signin";
  else if (/box|treasure|chest/.test(p)) kind = "box";
  else if (/ad|advert|reward/.test(p)) kind = "ad";
  else if (/task|mission/.test(p)) kind = "task";
  var isQuery = /list|info|query|detail|config|status|balance|home|feed|recommend/.test(p);
  var isDuckFeed = /luckyDuck\/feed$/.test(path);
  if (isDuckFeed) kind = "feed";
  if (kind && (method === "POST" || isDuckFeed) && (!isQuery || isDuckFeed)) {
    var templates = readJSON("ks-templates") || [];
    var key = kind + "|" + host + path + "|" + (typeof body === "string" ? body : "");
    var exists = templates.some(function (t) { return t.key === key; });
    if (!exists) {
      templates.push({ key: key, kind: kind, method: method, url: url.split("?")[0],
        query: query, body: typeof body === "string" ? body : "" });
      $persistentStore.write(JSON.stringify(templates), "ks-templates");
      $notification.post("快手极速版捕获", "已学到接口：" + kind, path);
    }
  }
  if (!$persistentStore.read("ks-capture-seen")) {
    $persistentStore.write("1", "ks-capture-seen");
    $notification.post("快手极速版捕获已触发", "已看到快手请求", "继续签到/开宝箱/看广告即可学接口");
  }
  $done({});
}

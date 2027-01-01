// yun139-capture.js — 移动云盘签到/任务接口捕获 (Loon http-request)
// 进「签到领云朵」页、做任务中心任务时记住接口模板与登录态，只存手机本地，不外传。
try {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];
  if (!lower["x-yun139-auto"]) {
    var path = url.split("?")[0].toLowerCase();
    try {
      var recent = JSON.parse($persistentStore.read("yun139-recent-paths") || "[]");
      if (!recent.length && typeof $notification !== "undefined")
        $notification.post("移动云盘捕获已触发", "", "已看到移动云盘请求，进签到领云朵/任务中心即可学接口");
      recent.unshift({ m: method, p: path.replace(/^https?:\/\//, ""), ts: Date.now() });
      $persistentStore.write(JSON.stringify(recent.slice(0, 80)), "yun139-recent-paths");
    } catch (e) {}
    var isSignin = /(sign|check_?in|clock|punch|attendance|cloud|yunduo)/.test(path);
    var isTask = /(task|mission|quest|daily|point|score|reward|claim|receive|collect|browse|read|view|like|share|comment|activity|welfare|growth|bonus|award|grant|finish|complete|bubble|bean)/.test(path);
    var isQuery = /(list|info|detail|query|status|home|index|config|banner|recommend|find|tab|fetch|page)/.test(path);
    if ((isSignin || isTask) && !isQuery && method === "POST") {
      var kind = isSignin ? "signin" : "task";
      var templates = [];
      try { templates = JSON.parse($persistentStore.read("yun139-templates") || "[]"); } catch (e) {}
      var sig = method + " " + path + " " + (($request.body || "").slice(0, 120));
      var existed = templates.some(function (t) { return t.sig === sig; });
      templates = templates.filter(function (t) { return t.sig !== sig; });
      templates.push({ sig: sig, kind: kind, url: url, method: method, body: $request.body || "", ts: Date.now() });
      $persistentStore.write(JSON.stringify(templates.slice(-30)), "yun139-templates");
      var keep = {};
      for (var name in lower) {
        if (/^(host|content-length|connection|accept-encoding)$/.test(name)) continue;
        keep[name] = lower[name];
      }
      var old = null;
      try { old = JSON.parse($persistentStore.read("yun139-auth") || "null"); } catch (e) {}
      if (old && old.headers) for (var n in old.headers) if (!keep[n]) keep[n] = old.headers[n];
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), "yun139-auth");
      var hostKey = "yun139-auth-" + url.replace(/^https?:\/\//, "").split("/")[0].replace(/[^A-Za-z0-9]/g, "_");
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), hostKey);
      if (!existed && typeof $notification !== "undefined")
        $notification.post("移动云盘签到", kind === "signin" ? "已学到签到接口" : "已学到任务接口", "之后每天定时自动执行，登录态只存手机本地。");
    }
  }
} catch (e) {}
$done({});

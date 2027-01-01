// yun139-capture.js — 移动云盘签到/任务接口捕获 (Loon http-request)
// 只学 /ycloud/signin/ 下的签到与任务接口，模板与登录态只存手机本地，不外传。
try {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];
  if (!lower["x-yun139-auto"]) {
    var path = url.split("?")[0].toLowerCase();
    if (path.indexOf("/ycloud/signin/") >= 0) {
      var kind = null;
      if (/startsignin/.test(path)) kind = "signin";
      else if (/dotaskpost|task\/click|receive|claim/.test(path)) kind = "task";
      else if (/tasklist|infov3/.test(path)) kind = "query";
      if (kind) {
        var templates = [];
        try { templates = JSON.parse($persistentStore.read("yun139-templates") || "[]"); } catch (e) {}
        var sig = method + " " + path + " " + (($request.body || "").slice(0, 160));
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
        if (!existed && kind !== "query" && typeof $notification !== "undefined")
          $notification.post("移动云盘签到", kind === "signin" ? "已学到签到接口" : "已学到任务接口", "之后每天定时自动执行，登录态只存手机本地。");
      }
    }
  }
} catch (e) {}
$done({});

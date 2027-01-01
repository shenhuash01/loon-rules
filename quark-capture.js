// quark-capture.js — 夸克网盘签到领空间接口捕获 (Loon http-request)
// 打开夸克网盘签到/领空间页时，记住签到接口模板与登录态，只存手机本地，不外传。
try {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];
  if (!lower["x-quark-auto"]) {
    var path = url.split("?")[0].toLowerCase();
    try {
      var recent = JSON.parse($persistentStore.read("quark-recent-paths") || "[]");
      if (!recent.length && typeof $notification !== "undefined")
        $notification.post("夸克捕获已触发", "", "已看到夸克网盘请求，进签到/领空间页即可学接口");
      recent.unshift({ m: method, p: path.replace(/^https?:\/\//, ""), ts: Date.now() });
      $persistentStore.write(JSON.stringify(recent.slice(0, 80)), "quark-recent-paths");
    } catch (e) {}
    var isReward = /(growth\/reward|act\/growth|capacity\/growth|sign|check_?in)/.test(path);
    if (isReward) {
      var kind = /reward/.test(path) ? "reward" : "info";
      var existed = !!$persistentStore.read("quark-" + kind + "-template");
      $persistentStore.write(JSON.stringify({ url: url, method: method, body: $request.body || "", ts: Date.now() }), "quark-" + kind + "-template");
      var keep = {};
      for (var name in lower) {
        if (/^(host|content-length|connection|accept-encoding)$/.test(name)) continue;
        keep[name] = lower[name];
      }
      var old = null;
      try { old = JSON.parse($persistentStore.read("quark-auth") || "null"); } catch (e) {}
      if (old && old.headers) for (var n in old.headers) if (!keep[n]) keep[n] = old.headers[n];
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), "quark-auth");
      if (!existed && typeof $notification !== "undefined")
        $notification.post("夸克网盘签到", kind === "reward" ? "已学到签到领空间接口" : "已学到成长信息接口", "之后每天定时自动签到，登录态只存手机本地。");
    }
  }
} catch (e) {}
$done({});

// gha-capture.js — 广汽本田签到/日常任务接口捕获 (Loon http-request)
// 手动签到、做日常任务时记住接口模板与登录态，只存手机本地，不外传。
// 点赞是开关式接口（重复点会取消），另从帖子页请求里收集帖子 id 池，
// 定时脚本每天挑 5 个没点过的帖子点赞。
try {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];
  if (!lower["x-gha-auto"]) {
    var path = url.split("?")[0].toLowerCase();
    try {
      var recent = JSON.parse($persistentStore.read("gha-recent-paths") || "[]");
      if (!recent.length && typeof $notification !== "undefined")
        $notification.post("广汽本田捕获已触发", "", "已看到广汽本田请求，继续签到/做日常任务即可学接口");
      recent.unshift({ m: method, p: path.replace(/^https?:\/\//, ""), ts: Date.now() });
      $persistentStore.write(JSON.stringify(recent.slice(0, 80)), "gha-recent-paths");
    } catch (e) {}
    // 收集帖子 id（纯数字长 id），供每日点赞挑新帖子
    var idm = url.match(/circlecontent\/(?:share\/fetch|checkIsEnable)\/(\d{10,})/);
    if (idm) {
      try {
        var pool = JSON.parse($persistentStore.read("gha-content-ids") || "[]");
        if (pool.indexOf(idm[1]) < 0) { pool.push(idm[1]); $persistentStore.write(JSON.stringify(pool.slice(-200)), "gha-content-ids"); }
      } catch (e) {}
    }
    if (/circlecontent\/page/.test(path) && method === "POST") {
      $persistentStore.write(JSON.stringify({ url: url, method: method, body: $request.body || "", ts: Date.now() }), "gha-feed-template");
      var keep0 = {};
      for (var n0 in lower) { if (!/^(host|content-length|connection|accept-encoding)$/.test(n0)) keep0[n0] = lower[n0]; }
      var old0 = null;
      try { old0 = JSON.parse($persistentStore.read("gha-auth") || "null"); } catch (e) {}
      if (old0 && old0.headers) for (var m0 in old0.headers) if (!keep0[m0]) keep0[m0] = old0.headers[m0];
      $persistentStore.write(JSON.stringify({ headers: keep0, ts: Date.now() }), "gha-auth");
    }
    var isSignin = /(sign|check_?in|clock|punch|attendance)/.test(path);
    var isTask = /(task|mission|quest|daily|point|score|integral|reward|claim|receive|collect|like|praise|comment|follow|activity|welfare|growth|coin|bonus|award|grant|unlock|finish|complete|completion)/.test(path);
    var isQuery = /(list|info|detail|query|status|home|index|config|banner|recommend|find|tab|fetch|share|commentnum|checkisenable|callback|memberintegral|member_action)/.test(path);
    if (((isSignin || isTask) && !isQuery && method === "POST") || /\/sign\/save/.test(path)) {
      var kind = isSignin ? "signin" : /\/like/.test(path) ? "like" : "task";
      var templates = [];
      try { templates = JSON.parse($persistentStore.read("gha-templates") || "[]"); } catch (e) {}
      var sig = method + " " + path + " " + (($request.body || "").slice(0, 120));
      var existed = templates.some(function (t) { return t.sig === sig; });
      templates = templates.filter(function (t) { return t.sig !== sig; });
      templates.push({ sig: sig, kind: kind, url: url, method: method, body: $request.body || "", ts: Date.now() });
      $persistentStore.write(JSON.stringify(templates.slice(-30)), "gha-templates");
      var keep = {};
      for (var name in lower) {
        if (/^(host|content-length|connection|accept-encoding)$/.test(name)) continue;
        keep[name] = lower[name];
      }
      var old = null;
      try { old = JSON.parse($persistentStore.read("gha-auth") || "null"); } catch (e) {}
      if (old && old.headers) for (var n in old.headers) if (!keep[n]) keep[n] = old.headers[n];
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), "gha-auth");
      var hostKey = "gha-auth-" + url.replace(/^https?:\/\//, "").split("/")[0].replace(/[^A-Za-z0-9]/g, "_");
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), hostKey);
      if (!existed && typeof $notification !== "undefined")
        $notification.post("广汽本田签到", kind === "signin" ? "已学到签到接口" : kind === "like" ? "已学到点赞接口" : "已学到日常任务接口", "之后每天定时自动执行，登录态只存手机本地。");
    }
  }
} catch (e) {}
$done({});

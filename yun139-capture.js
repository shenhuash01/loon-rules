// yun139-capture.js — 移动云盘凭据捕获 (Loon http-request)
// 改自 TomCatXue/MyCookieCenter 的 yundisk.cookie.js 思路：
// 打开移动云盘 App 抓 Authorization+UA，进签到页领云朵抓 deviceToken，只存手机本地，不外传、不自动同步。
try {
  var url = ($request && $request.url) || "";
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];
  if (!lower["x-yun139-auto"]) {
    var acct = null;
    try { acct = JSON.parse($persistentStore.read("ydyp-account") || "null"); } catch (e) {}
    if (!acct) acct = {};
    var changed = false;
    if (/user-njs\.yun\.139\.com\/user\//.test(url) && lower["authorization"]) {
      if (acct.Authorization !== lower["authorization"]) { acct.Authorization = lower["authorization"]; changed = true; }
      if (lower["user-agent"] && acct.ua !== lower["user-agent"]) { acct.ua = lower["user-agent"]; changed = true; }
    }
    if (/receivev3/i.test(url)) {
      try {
        var body = JSON.parse($request.body || "{}");
        if (body.deviceId && acct.deviceToken !== body.deviceId) { acct.deviceToken = body.deviceId; changed = true; }
      } catch (e) {}
      if (lower["user-agent"] && !acct.ua) { acct.ua = lower["user-agent"]; changed = true; }
    }
    if (changed) {
      var prev = null;
      try { prev = JSON.parse($persistentStore.read("ydyp-account") || "null"); } catch (e) {}
      $persistentStore.write(JSON.stringify(acct), "ydyp-account");
      // 只在首次捕获、或设备令牌新补齐时通知；日常 Authorization 轮换静默更新
      var firstTime = !prev || !prev.Authorization;
      var tokenNew = acct.deviceToken && !(prev && prev.deviceToken);
      if ((firstTime || tokenNew) && typeof $notification !== "undefined")
        $notification.post("移动云盘签到", tokenNew ? "凭据齐全" : "已捕获凭据",
          acct.deviceToken ? "Authorization 与设备令牌齐全，之后每天自动签到。" : "已抓 Authorization，再进签到页领一次云朵补设备令牌。");
    }
  }
} catch (e) {}
$done({});

// yfd-capture.js — 猿辅导登录态捕获 (Loon http-request)
// 用户打开猿辅导宝石商城/签到页时，把请求里的登录态存到手机本地
// 持久存储 yfd-auth，供 yfd-report-cron.js 每天签到后上报使用。
// 登录态只留在手机上：不打印、不外传，同步任务也从不读取这个键。

try {
  var url = ($request && $request.url) || "";
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];

  var query = {};
  var qIndex = url.indexOf("?");
  if (qIndex >= 0) {
    url
      .slice(qIndex + 1)
      .split("&")
      .forEach(function (pair) {
        var eq = pair.indexOf("=");
        if (eq > 0) query[pair.slice(0, eq)] = pair.slice(eq + 1);
      });
  }

  if (lower["cookie"] && query["YFD_U"] && !lower["x-yfd-auto-claim"]) {
    var keepHeaders = {};
    ["cookie", "user-agent", "referer", "origin", "content-type", "accept", "accept-language"].forEach(
      function (name) {
        if (lower[name]) keepHeaders[name] = lower[name];
      },
    );
    var keepQuery = {};
    ["YFD_U", "validDays", "_hostProductId", "_productId", "version"].forEach(function (name) {
      if (query[name]) keepQuery[name] = query[name];
    });
    // 合并更新：新请求缺签到必需参数（如 validDays）时保留旧捕获的值，
    // 不要整包覆盖把已抓到的参数冲掉。
    var old = null;
    try {
      old = JSON.parse($persistentStore.read("yfd-auth") || "null");
    } catch (e) {}
    if (old && old.query) {
      ["YFD_U", "validDays", "_hostProductId", "_productId", "version"].forEach(function (name) {
        if (!keepQuery[name] && old.query[name]) keepQuery[name] = old.query[name];
      });
    }
    if (old && old.headers) {
      ["cookie", "user-agent", "referer", "origin", "content-type", "accept", "accept-language"].forEach(
        function (name) {
          if (!keepHeaders[name] && old.headers[name]) keepHeaders[name] = old.headers[name];
        },
      );
    }
    $persistentStore.write(
      JSON.stringify({ headers: keepHeaders, query: keepQuery, ts: Date.now() }),
      "yfd-auth",
    );
  }
} catch (e) {}

$done({});

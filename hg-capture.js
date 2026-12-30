// hg-capture.js — 红果签到/宝箱/预约接口捕获 (Loon http-request)
// 用户在红果 App 手动签到/领宝箱/预约领金币时，记住接口模板（URL/方法/body）
// 与登录态 headers，只存手机本地持久存储，不打印、不外传。
// 模板键：hg-signin-template / hg-chest-template / hg-reserve-template / hg-reserve-claim-template；登录态键：hg-auth。

try {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var headers = ($request && $request.headers) || {};
  var lower = {};
  for (var h in headers) lower[h.toLowerCase()] = headers[h];

  // 自动调用带标记头，跳过，避免覆盖学到的模板
  if (!lower["x-hg-auto"]) {
    var path = url.split("?")[0].toLowerCase();
    // 诊断：记录最近路径（仅域名+路径+方法，不含 query/凭据），供排查未命中
    try {
      var recent = JSON.parse($persistentStore.read("hg-recent-paths") || "[]");
      if (!recent.length && typeof $notification !== "undefined") $notification.post("红果捕获已触发", "", "已看到红果请求，继续签到/领宝箱/预约即可学接口");
      recent.unshift({ m: method, p: path.replace(/^https?:\/\//, ""), ts: Date.now() });
      $persistentStore.write(JSON.stringify(recent.slice(0, 60)), "hg-recent-paths");
    } catch (e) {}
    var isReserve = /(reserve|reservation|appoint|booking|pre_?order|subscribe|remind|schedule)/.test(path);
    var isChest = /(chest|treasure|box|hongbao|red_?packet|lucky|draw|lottery|open_?box)/.test(path);
    var isSignin = /(sign|check_?in|clock|punch|attendance|daily)/.test(path);
    var isClaim = /(claim|receive|reward|coin|gold|task|welfare|benefit|incentive|mission|quest|activity|points?|score|wallet|balance|exchange|growth|unlock|grant|award|bonus)/.test(path);

    // 只学疑似领取动作：POST 命中关键词即学；GET 需命中且非纯查询类
    var isQuery = /(list|info|detail|query|status|home|index|config)/.test(path);
    if ((isReserve || isChest || isSignin || isClaim) && (method === "POST" || !isQuery)) {
      var kind = isReserve ? (isClaim && /(claim|receive|collect)/.test(path) ? "reserve-claim" : "reserve") : isChest ? "chest" : "signin";
      var key = "hg-" + kind + "-template";
      var existed = !!$persistentStore.read(key);
      $persistentStore.write(
        JSON.stringify({
          url: url,
          method: method,
          body: $request.body || "",
          ts: Date.now(),
        }),
        key,
      );

      // 登录态 headers 合并更新，缺失项保留旧值
      var keep = {};
      ["cookie", "user-agent", "referer", "origin", "content-type", "accept", "accept-language", "authorization"].forEach(
        function (name) {
          if (lower[name]) keep[name] = lower[name];
        },
      );
      var old = null;
      try {
        old = JSON.parse($persistentStore.read("hg-auth") || "null");
      } catch (e) {}
      if (old && old.headers) {
        for (var n in old.headers) if (!keep[n]) keep[n] = old.headers[n];
      }
      $persistentStore.write(JSON.stringify({ headers: keep, ts: Date.now() }), "hg-auth");

      if (!existed && typeof $notification !== "undefined") {
        $notification.post(
          "红果签到",
          kind === "chest" ? "已学到宝箱领取接口" : kind === "reserve" ? "已学到预约接口" : kind === "reserve-claim" ? "已学到预约金币领取接口" : "已学到签到接口",
          "之后将按定时自动领取，登录态只存手机本地。",
        );
      }
    }
  }
} catch (e) {}

$done({});

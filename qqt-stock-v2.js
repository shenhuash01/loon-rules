
function barkPush(title, body) {
  try {
    var k = $persistentStore.read("bark_key");
    if (!k) return;
    var url = "http://100.99.92.57:18080/" + k + "/" + encodeURIComponent(title) + "/" + encodeURIComponent(body || "");
    $httpClient.get(url, function () {});
  } catch (e) {}
}
function notify2(t, s, b) { $notification.post(t, s, b); barkPush(t, (s || "") + (b ? " " + b : "")); }
// 全球通星动日 库存查询（只查不抢）
// http-request: 打开星动日页面时自动抓 cookie 存本地
// cron 10:00: 查 WPS 超级会员月卡库存并通知，提醒手动领取
const KEY = "qqt_cookie";
const BASE = "https://qqt.cmicrwx.cn/2016tyjf/xhmqqthy";
const TARGET = "WPS";
if (typeof $request !== "undefined" && $request && $request.url && $request.headers) {
  const h = $request.headers;
  const cookie = h.Cookie || h.cookie;
  if (cookie && cookie.length > 50 && $persistentStore.read(KEY) !== cookie) {
    const first = !$persistentStore.read(KEY);
    $persistentStore.write(cookie, KEY);
    if (first) notify2("星动日库存查询", "cookie 已抓取", "每天10:00查库存提醒");
  }
  $done({});
} else {
  const cookie = $persistentStore.read(KEY);
  if (!cookie) { notify2("星动日库存查询", "还没有 cookie", "请先打开一次星动日页面"); $done(); }
  else {
    $httpClient.get({ url: BASE + "/normal/normalNewProdList", headers: { Cookie: cookie, "X-Requested-With": "XMLHttpRequest", Referer: BASE + "/res/wap/xdrNormal.html" } }, function (e, r, data) {
      let prod = null;
      try { prod = (JSON.parse(data).data.prodList || []).filter(p => p.qyName.indexOf(TARGET) >= 0)[0]; } catch (err) {}
      if (!prod) { notify2("星动日库存查询", "没查到 WPS 权益", "cookie 可能失效，打开一次星动日页面刷新"); $done(); return; }
      const stock = prod.stock != null ? prod.stock : "未知";
      notify2("星动日库存查询", prod.qyName + " 剩余库存 " + stock, prod.isOwn ? "本月已领过一款" : "10点刷新库存，记得手动领取");
      $done();
    });
  }
}

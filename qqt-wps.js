// 全球通星动日 WPS 超级会员月卡 每日10点抢兑
// http-request: 打开星动日页面时自动抓 cookie 存本地
// cron 9:59: 等到10:00整连发领取，每月领到一次后当月不再跑
const KEY = "qqt_cookie";
const DONE_KEY = "qqt_wps_done_month";
const BASE = "https://qqt.cmicrwx.cn/2016tyjf/xhmqqthy";
const TARGET = "WPS";
if (typeof $request !== "undefined" && $request && $request.url && $request.headers) {
  const h = $request.headers;
  const cookie = h.Cookie || h.cookie;
  if (cookie && cookie.length > 50 && $persistentStore.read(KEY) !== cookie) {
    $persistentStore.write(cookie, KEY);
    $notification.post("星动日抢WPS", "cookie 已更新", "每天10点自动抢兑");
  }
  $done({});
} else {
  const now = new Date();
  const month = now.getFullYear() + "-" + (now.getMonth() + 1);
  if ($persistentStore.read(DONE_KEY) === month && !(typeof $argument !== "undefined" && $argument === "force")) {
    $done();
  } else {
    const target = new Date(now); target.setHours(10, 0, 0, 0);
    const wait = Math.max(0, target - now - 300);
    setTimeout(claim, (typeof $argument !== "undefined" && $argument === "now") ? 0 : wait);
  }
}
function headers(cookie) {
  return { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest", Referer: BASE + "/res/wap/xdrNormal.html" };
}
function claim() {
  const cookie = $persistentStore.read(KEY);
  if (!cookie) { $notification.post("星动日抢WPS", "还没有 cookie", "请先打开一次星动日页面"); $done(); return; }
  $httpClient.get({ url: BASE + "/normal/normalNewProdList", headers: headers(cookie) }, function (e, r, data) {
    let prod = null;
    try { prod = (JSON.parse(data).data.prodList || []).filter(p => p.qyName.indexOf(TARGET) >= 0)[0]; } catch (err) {}
    if (!prod) { $notification.post("星动日抢WPS", "没找到 WPS 权益", String(data).slice(0, 100)); $done(); return; }
    if (prod.isOwn) {
      const now = new Date();
      $persistentStore.write(now.getFullYear() + "-" + (now.getMonth() + 1), DONE_KEY);
      $notification.post("星动日抢WPS", "本月已领过", prod.qyName);
      $done(); return;
    }
    let tries = 0;
    (function attempt() {
      tries++;
      $httpClient.post({
        url: BASE + "/normal/initNormalNewQy",
        headers: headers(cookie),
        body: "productId=" + prod.id + "&isRandom=0&channelCode=75442&sourece="
      }, function (e2, r2, d2) {
        let msg = d2;
        try { msg = JSON.parse(d2).msg || d2; } catch (err) {}
        if (msg.indexOf("成功") >= 0) {
          const now = new Date();
          $persistentStore.write(now.getFullYear() + "-" + (now.getMonth() + 1), DONE_KEY);
          $notification.post("星动日抢WPS", "抢到了！", prod.qyName);
          $done();
        } else if (tries < 20) {
          setTimeout(attempt, 500);
        } else {
          $notification.post("星动日抢WPS", "没抢到：" + msg, "明天10点再试");
          $done();
        }
      });
    })();
  });
}

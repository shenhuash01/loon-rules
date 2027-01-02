
function barkPush(title, body) {
  try {
    var k = $persistentStore.read("bark_key");
    if (!k) return;
    var url = "http://100.99.92.57:18080/" + k + "/" + encodeURIComponent(title) + "/" + encodeURIComponent(body || "");
    $httpClient.get(url, function () {});
  } catch (e) {}
}
function notify2(t, s, b) { $notification.post(t, s, b); barkPush(t, (s || "") + (b ? " " + b : "")); }
// 全球通星动日自动签到
// 复用库存插件抓的 cookie（qqt_cookie，只存手机本地）
// cron: 查签到状态 -> 未签则签到 -> 有待领奖品则领取 -> 通知
const KEY = "qqt_cookie";
const BASE = "https://qqt.cmicrwx.cn/2016tyjf/xhmqqthy";
const SSPID = "75442";
const cookie = $persistentStore.read(KEY);
function headers() {
  return { Cookie: cookie, "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", Referer: BASE + "/res/wap/xdrNormal.html" };
}
function getInfo(cb) {
  $httpClient.get({ url: BASE + "/sign/info", headers: headers() }, function (e, r, data) {
    let j = null; try { j = JSON.parse(data); } catch (err) {}
    cb(j);
  });
}
function claim(day, done) {
  const prizes = day ? (Array.isArray(day.newPrize) ? day.newPrize : (day.newPrize ? [day.newPrize] : [])) : [];
  const pending = prizes.filter(p => p.prizeStatus === 0);
  if (!pending.length) { done(""); return; }
  let msgs = [], i = 0;
  (function next() {
    if (i >= pending.length) { done(msgs.length ? "，" + msgs.join("；") : ""); return; }
    const p = pending[i++];
    $httpClient.post({ url: BASE + "/sign/toaccept", headers: headers(), body: JSON.stringify({ sspid: SSPID, dayNum: day.dayNum, prizeId: Number(p.prizeId), mark: true }) }, function (e, r, data) {
      let j = null; try { j = JSON.parse(data); } catch (err) {}
      msgs.push(j && j.status === "1" ? "已领：" + p.prizeName : "领奖返回：" + (j ? j.msg : "无响应"));
      next();
    });
  })();
}
if (typeof $argument !== "undefined" && $argument === "ping") {
  if (cookie) $httpClient.get({url:BASE+"/sign/info",headers:headers()},function(){$done();});
  else $done();
} else if (typeof $request !== "undefined" && $request && $request.headers) {
  const h = $request.headers; const c = h.Cookie || h.cookie;
  if (c && c.length > 50 && $persistentStore.read(KEY) !== c) {
    const first = !$persistentStore.read(KEY);
    $persistentStore.write(c, KEY);
    if (first) notify2("星动日签到", "cookie 已抓取", "每天8:10自动签到");
  }
  $done({});
} else if (!cookie) {
  notify2("星动日签到", "还没有 cookie", "请先打开一次星动日页面");
  $done();
} else {
  getInfo(function (info) {
    if (!info || info.status !== "1") {
      notify2("星动日签到", "查询失败，cookie 可能失效", "打开一次星动日页面刷新");
      $done(); return;
    }
    const days = info.data.signDates || [];
    const signed = days.filter(d => d.signStatus === 1);
    const today = days.filter(d => d.signStatus === 0)[0];
    if (!today && signed.length) {
      const last = signed[signed.length - 1];
      claim(last, function (msg) {
        notify2("星动日签到", "今天已签到（第" + last.dayNum + "天）" + msg, "");
        $done();
      });
      return;
    }
    $httpClient.post({ url: BASE + "/sign/sign", headers: headers(), body: JSON.stringify({ sspid: SSPID }) }, function (e, r, data) {
      let j = null; try { j = JSON.parse(data); } catch (err) {}
      if (!j || j.status !== "1") {
        notify2("星动日签到", "签到失败：" + (j ? j.msg : "无响应"), "");
        $done(); return;
      }
      getInfo(function (info2) {
        const days2 = (info2 && info2.data && info2.data.signDates) || [];
        const signed2 = days2.filter(d => d.signStatus === 1);
        const last = signed2[signed2.length - 1];
        claim(last, function (msg) {
          notify2("星动日签到", "签到成功（第" + (last ? last.dayNum : "?") + "天）" + msg, "");
          $done();
        });
      });
    });
  });
}

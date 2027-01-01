// quark-signin.js — 夸克网盘每日签到领空间 (Loon cron，每天 08:30)
// 用捕获到的 kps/sign/vcode 参数调官方成长接口：先查成长信息，未签则签到。
// 参数只存手机本地。结果经自建 Bark 推送。
var barkPending = 0, doneRequested = false;
function finishDone() {
  if (barkPending > 0) { doneRequested = true; setTimeout(function () { $done({}); }, 6000); return; }
  $done({});
}
function readJSON(key) {
  try { var raw = $persistentStore.read(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function notify(title, subtitle, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, subtitle, body); return; }
  var text = subtitle + (body ? "\n" + body : "");
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(text) + "?group=" + encodeURIComponent("夸克网盘") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function fmtMB(bytes) {
  var mb = Number(bytes) / 1024 / 1024;
  if (!isFinite(mb)) return "";
  return mb >= 1024 ? (mb / 1024).toFixed(2) + "GB" : Math.round(mb) + "MB";
}
function main() {
  var tpl = readJSON("quark-info-template") || readJSON("quark-reward-template");
  var auth = readJSON("quark-auth");
  if (!tpl || !tpl.url) {
    notify("夸克网盘 ⚠️", "签到：未学到接口", "打开夸克网盘页一次即可学接口");
    finishDone(); return;
  }
  var query = tpl.url.split("?")[1] || "";
  var params = {};
  query.split("&").forEach(function (pair) {
    var idx = pair.indexOf("=");
    if (idx > 0) params[pair.slice(0, idx)] = pair.slice(idx + 1);
  });
  var keep = ["kps", "sign", "vcode"].filter(function (k) { return params[k]; });
  if (keep.length < 3) {
    notify("夸克网盘 ⚠️", "签到：参数不全", "打开夸克网盘页一次重新学接口");
    finishDone(); return;
  }
  var qs = "pr=ucpro&fr=android&" + keep.map(function (k) { return k + "=" + params[k]; }).join("&");
  var headers = {};
  if (auth && auth.headers) for (var h in auth.headers) headers[h] = auth.headers[h];
  headers["X-Quark-Auto"] = "1";
  headers["Content-Type"] = "application/json";
  var infoUrl = "https://drive-m.quark.cn/1/clouddrive/capacity/growth/info?" + qs;
  var signUrl = "https://drive-m.quark.cn/1/clouddrive/capacity/growth/sign?" + qs;
  function report(ok, capSign, total) {
    var reward = capSign ? fmtMB(capSign.sign_daily_reward) : "";
    var progress = capSign && capSign.sign_progress !== undefined
      ? capSign.sign_progress + "/" + (capSign.sign_target || "?") : "";
    notify("夸克网盘" + (ok ? " ✅" : " ⚠️"),
      "签到：" + (ok ? "成功" + (reward ? " +" + reward : "") : "失败"),
      [progress ? "连签进度 " + progress : "", total ? "总空间 " + fmtMB(total) : ""].filter(Boolean).join("\n"));
    finishDone();
  }
  $httpClient.get({ url: infoUrl, headers: headers, timeout: 15000 }, function (err, resp, data) {
    var info = null;
    try { info = JSON.parse(data || "{}").data; } catch (e) {}
    if (err || !info || !info.cap_sign) { report(false, null, 0); return; }
    if (info.cap_sign.sign_daily) { report(true, info.cap_sign, info.total_capacity); return; }
    $httpClient.post({ url: signUrl, headers: headers, body: JSON.stringify({ sign_cyclic: true }), timeout: 15000 },
      function (err2, resp2, data2) {
        var signData = null;
        try { signData = JSON.parse(data2 || "{}").data; } catch (e) {}
        if (err2 || !signData || signData.sign_daily_reward === undefined) { report(false, info.cap_sign, info.total_capacity); return; }
        info.cap_sign.sign_daily_reward = signData.sign_daily_reward;
        report(true, info.cap_sign, info.total_capacity);
      });
  });
}
try { main(); } catch (e) { $done({}); }

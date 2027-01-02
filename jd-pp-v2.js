function barkPush(title, body) {
  try {
    var k = $persistentStore.read("bark_key");
    if (!k) return;
    $httpClient.get("http://100.99.92.57:18080/" + k + "/" + encodeURIComponent(title) + "/" + encodeURIComponent(body || "") + "?group=" + encodeURIComponent("京东保价"), function () {});
  } catch (e) {}
}
function notify2(t, s, b) { $notification.post(t, s, b); barkPush(t, (s || "") + (b ? "\n" + b : "")); }
// 京东一键保价：打开京东客户服务点一次一键价保抓取请求，之后每天自动重放
const KEY = "jd_pp_req";
if (typeof $request !== "undefined" && $request && $request.url) {
  const u = $request.url;
  if (/skuOnce|sitepp|priceProtect/i.test(u) || /skuOnce|sitepp/i.test($request.body || "")) {
    const saved = JSON.stringify({ url: u, method: $request.method || "POST", headers: $request.headers, body: $request.body || "" });
    if ($persistentStore.read(KEY) !== saved) {
      const first = !$persistentStore.read(KEY);
      $persistentStore.write(saved, KEY);
      if (first) notify2("京东一键保价", "请求已抓取", "之后每天 9:30 自动保价");
    }
  }
  $done({});
} else {
  const raw = $persistentStore.read(KEY);
  if (!raw) { notify2("京东一键保价", "还没有抓到请求", "打开京东-客户服务-一键价保点一次"); $done(); }
  else {
    const req = JSON.parse(raw);
    const opts = { url: req.url, headers: req.headers, body: req.body };
    const cb = function (e, r, data) {
      let title = "京东一键保价", lines = [];
      try {
        const j = JSON.parse(data);
        const d = j.data || j.result || j;
        const succ = d.succNum != null ? d.succNum : (j.succNum != null ? j.succNum : null);
        const amount = d.totalAmount != null ? d.totalAmount : (d.refundAmount != null ? d.refundAmount : (d.amount != null ? d.amount : null));
        if (succ != null && succ > 0) {
          lines.push("保价成功 " + succ + " 单");
          if (amount != null) lines.push("退差价 " + amount + " 元");
        } else if (succ === 0) {
          lines.push("今日无可保价订单");
        }
        const msg = j.responseMessage || j.msg || j.message || d.msg || "";
        if (msg && lines.join("").indexOf(msg) < 0) lines.push(msg);
        if (!lines.length) lines.push("已执行，结果未知");
      } catch (err) {
        lines.push("执行失败，签名可能已过期");
        lines.push("打开京东点一次一键价保刷新");
      }
      notify2(title, lines[0], lines.slice(1).join("\n"));
      $done();
    };
    if ((req.method || "POST").toUpperCase() === "GET") $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
  }
}

function barkPush(title, body) {
  try {
    var k = $persistentStore.read("bark_key");
    if (!k) return;
    $httpClient.get("http://100.99.92.57:18080/" + k + "/" + encodeURIComponent(title) + "/" + encodeURIComponent(body || ""), function () {});
  } catch (e) {}
}
function notify2(t, s, b) { $notification.post(t, s, b); barkPush(t, (s || "") + (b ? " " + b : "")); }
// 京东一键保价：打开京东客户服务点一次一键价保抓取请求，之后每天自动重放
const KEY = "jd_pp_req";
if (typeof $request !== "undefined" && $request && $request.url) {
  const u = $request.url;
  if (/skuOnce|sitepp|priceProtect/i.test(u) || /skuOnce|sitepp/i.test($request.body || "")) {
    const saved = JSON.stringify({ url: u, method: $request.method || "POST", headers: $request.headers, body: $request.body || "" });
    if ($persistentStore.read(KEY) !== saved) {
      $persistentStore.write(saved, KEY);
      notify2("京东一键保价", "请求已抓取", "之后每天自动保价");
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
      let msg = "";
      try { const j = JSON.parse(data); msg = j.responseMessage || j.msg || j.message || JSON.stringify(j).slice(0, 120); } catch (err) { msg = (data || "").slice(0, 120); }
      notify2("京东一键保价", "已执行", msg);
      $done();
    };
    if ((req.method || "POST").toUpperCase() === "GET") $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
  }
}

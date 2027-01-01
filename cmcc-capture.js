// 中国移动凭证抓取：只发到自家飞牛（tailnet），不外传
function send(kind, payload) {
  payload.kind = kind;
  $httpClient.post({ url: "http://100.99.92.57:18081/", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, function (e, r, d) {
    $notification.post("移动凭证抓取", kind + (r && r.status === 200 ? " 已存到飞牛" : " 发送失败"), "");
  });
}
if (typeof $request !== "undefined" && $request && $request.url) {
  const u = $request.url;
  if (/appTokenLogin/.test(u)) {
    send("apptoken", { url: u, headers: $request.headers, body: $request.body || "" });
  } else if (/uamonekeylogin/.test(u)) {
    send("onkeylogin", { url: u, headers: $request.headers, body: $request.body || "" });
  }
  $done({});
} else { $done(); }

const KEY = "cmcc_mark_cookie";
const BASE = "https://wx.10086.cn/qwhdhub/api/mark/mark31";
function notify(t, s, b) { $notification.post(t, s, b); }
if (typeof $response !== "undefined" && $response.headers) {
  const jar = JSON.parse($persistentStore.read(KEY + "_jar") || "{}");
  let changed = false;
  for (const k in $response.headers) {
    if (k.toLowerCase() !== "set-cookie") continue;
    const vals = Array.isArray($response.headers[k]) ? $response.headers[k] : [$response.headers[k]];
    for (const v of vals) {
      const pair = String(v).split(";")[0];
      const eq = pair.indexOf("=");
      if (eq > 0) { const name = pair.slice(0, eq).trim(); if (jar[name] !== pair.trim()) { jar[name] = pair.trim(); changed = true; } }
    }
  }
  if (changed) {
    $persistentStore.write(JSON.stringify(jar), KEY + "_jar");
    $persistentStore.write(Object.values(jar).join("; "), KEY);
    if (jar["QWHD_SESSION_TOKEN"] && jar["cmccssotoken"]) notify("移动签到有礼", "", "登录态已保存，每天8:05自动签到");
  }
  $done({});
} else {
  const cookie = $persistentStore.read(KEY);
  if (!cookie) { notify("移动签到有礼", "", "还没抓到登录态，先打开一次天天领奖"); $done(); }
  else {
    const headers = { "Content-Type": "application/json", "Cookie": cookie, "Referer": "https://wx.10086.cn/qwhdhub/qwhdmark/1021122301", "Origin": "https://wx.10086.cn", "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15" };
    const post = (url, body, cb) => $httpClient.post({ url, headers, body: JSON.stringify(body || {}) }, (e, r, data) => {
      let j = null; try { j = JSON.parse(data); } catch (err) {}
      cb(j, r ? r.status : 0);
    });
    const d = new Date();
    const today = "" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    post(BASE + "/markstatus", {}, (j) => {
      if (!j || !j.data) { notify("移动签到有礼", "", "查状态失败，登录态可能过期，打开一次天天领奖刷新"); $done(); return; }
      const signed = (j.data.markstatus || []).some(x => x.date === today && x.status === "1");
      const claim = (msg) => {
        const tasks = (j.data.myTaskInfo || []).filter(t => t.lackDay <= 0 && t.prize && t.prize.status === "0");
        if (!tasks.length) { notify("移动签到有礼", "", msg); $done(); return; }
        let i = 0, got = [];
        (function next() {
          if (i >= tasks.length) { notify("移动签到有礼", "", msg + (got.length ? "，已领：" + got.join("、") : "")); $done(); return; }
          const t = tasks[i++];
          post(BASE + "/taskAward/" + t.id, {}, (r) => { if (r && r.success) got.push(t.prize.name); next(); });
        })();
      };
      if (signed) claim("今天已签到");
      else post(BASE + "/domark", { date: today }, (r) => claim(r && r.success ? "签到成功" : "签到返回：" + (r ? r.msg : "无响应")));
    });
  }
}

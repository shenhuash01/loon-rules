// 申公社（上海工会）每日自动签到
// http-request 模式：打开申公社时自动抓取 token 存本地
// cron 模式：每天带 token 请求签到接口
const KEY = "sgs_token";
if (typeof $request !== "undefined" && $request.headers) {
  const h = $request.headers;
  const token = h.token || h.Token || h.TOKEN;
  if (token) {
    const old = $persistentStore.read(KEY);
    if (old !== token) {
      $persistentStore.write(token, KEY);
      $notification.post("申公社签到", "token 已更新", "每日自动签到将使用新 token");
    }
  }
  $done({});
} else {
  // 随机延迟 0~30 分钟（cron 8:00 触发，实际 8:00~8:30 间随机签到）
  const delay = Math.floor(Math.random() * 30 * 60 * 1000);
  setTimeout(function () { sign(); }, delay);
}
function sign() {
  const token = $persistentStore.read(KEY);
  if (!token) {
    $notification.post("申公社签到", "还没有 token", "请先打开一次申公社小程序");
    $done();
  } else {
    const url = "https://fwdt.shszgh.cn/fwdt-wechat-xc/api/integral/sign?_t=" + Date.now();
    $httpClient.get({ url: url, headers: { token: token } }, function (error, response, data) {
      if (error) {
        $notification.post("申公社签到", "请求失败", String(error));
      } else {
        let msg = data;
        try { msg = JSON.parse(data).msg || data; } catch (e) {}
        if (msg.indexOf("成功") >= 0 || msg.indexOf("已签") >= 0) {
          $notification.post("申公社签到", msg, "");
        } else {
          $notification.post("申公社签到", "可能 token 失效：" + msg, "请打开一次申公社刷新 token");
        }
      }
      $done();
    });
  }
}

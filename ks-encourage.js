// ks-encourage-draft.js — 草稿，未安装。快手饭补 + 起床任务自动领 (Loon cron)
// 依据 2027-01-02 上午抓包：
//   饭补 POST encourage.kuaishou.com/rest/wd/encourage/unionTask/dish/report（早饭 +66，提示午饭 11:00-14:00）
//   起床 POST encourage.kuaishou.com/rest/wd/encourage/unionTask/reward（KUAISHOU_SLEEP_WAKE_UP +188）
// 重放手机本地 ks-templates 里捕获的原样模板 + ks-auth-encourage_kuaishou_com 原样 headers
// （招财鸭教训：改 headers 会签名失败）。登录态/模板只存手机本地。
// 安装前待核：模板 body 是否区分早/午/晚餐次；若区分，需每个餐次手动领一次学模板后按餐次选模板。
function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
var lines = [];
function log(s) { lines.push(String(s)); }
var auth = readJSON("ks-auth-encourage_kuaishou_com") || readJSON("ks-auth") || {};
var headers = {};
Object.keys(auth.headers || {}).forEach(function (k) { headers[k] = auth.headers[k]; });
headers["x-ks-auto"] = "1";
function replay(tpl) {
  return new Promise(function (resolve) {
    $httpClient.post({
      url: tpl.url + (tpl.query ? "?" + tpl.query : ""),
      headers: headers, body: tpl.body || "{}", timeout: 20000
    }, function (err, resp, data) {
      var j = null; try { j = JSON.parse(data || "{}"); } catch (e) {}
      resolve({ err: err, status: resp && resp.status, json: j });
    });
  });
}
function amountOf(j) {
  if (!j) return null;
  var d = j.data || {};
  return d.amount != null ? d.amount : (d.coinAmount != null ? d.coinAmount : (d.rewardAmount != null ? d.rewardAmount : null));
}
function describe(name, r) {
  var j = r.json || {};
  var amt = amountOf(j);
  if (j.result === 1) log(name + "：成功" + (amt != null ? " +" + amt + " 金币" : ""));
  else log(name + "：" + (j.error_msg || j.message || ("result=" + (j.result != null ? j.result : r.status || r.err || "未知"))));
}
var barkPending = 0, doneRequested = false;
function finishDone() {
  if (barkPending > 0) { doneRequested = true; setTimeout(function () { $done({}); }, 6000); return; }
  $done({});
}
function notify(title, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, "", body); return; }
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(body) + "?group=" + encodeURIComponent("快手") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, "", body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var templates = readJSON("ks-templates") || [];
  var dishTpl = templates.filter(function (t) { return /unionTask\/dish\/report/.test(t.url); }).pop();
  var wakeTpl = templates.filter(function (t) { return /unionTask\/reward/.test(t.url); }).pop();
  var hour = new Date().getHours();
  var jobs = [];
  // 早上跑：起床 + 早饭补；11-14 点跑：午饭补。晚饭窗口未实测，先不自动。
  if (hour < 11 && wakeTpl) jobs.push(["起床任务", wakeTpl]);
  if (dishTpl && (hour < 11 || (hour >= 11 && hour < 14))) jobs.push(["饭补", dishTpl]);
  if (!jobs.length) { log("无可领模板或不在窗口"); notify("快手饭补/起床 ⚠️", lines.join("\n")); finishDone(); return; }
  var chain = Promise.resolve();
  jobs.forEach(function (job) {
    chain = chain.then(function () { return replay(job[1]); })
      .then(function (r) { describe(job[0], r); });
  });
  chain.then(function () {
    notify(lines.some(function (l) { return /失败|result=/.test(l); }) ? "快手饭补/起床 ⚠️" : "快手饭补/起床 ✅", lines.join("\n"));
    finishDone();
  }).catch(function (e) {
    notify("快手饭补/起床 ⚠️", "失败：" + e.message);
    finishDone();
  });
}
try { main(); } catch (e) { $done({}); }

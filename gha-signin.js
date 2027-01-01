// gha-signin.js — 广汽本田每日签到+日常任务 (Loon cron，每天 08:20)
// 重放学到的签到/任务接口；点赞每天挑 5 个没点过的帖子（开关式，重复点会取消）。
// 未学到绝不猜测调用。结果经自建 Bark 推送，失败回退本地通知。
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
  var text = subtitle + (body ? "，" + body : "");
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(text) + "?group=" + encodeURIComponent("广汽本田") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var seenLike = false;
  var templates = (readJSON("gha-templates") || []).filter(function (t) {
    if (!((t.method === "POST" || t.kind === "signin") && !/(find|query|fetch|share|callback|memberintegral|member_action)/i.test(t.url))) return false;
    if (t.kind === "like") { if (seenLike) return false; seenLike = true; }
    return true;
  });
  var auth = readJSON("gha-auth");
  if (!templates.length || !auth || !auth.headers) {
    notify("广汽本田签到", "还没学到接口", "打开广汽本田 App 手动签到、做一次日常任务即可学接口");
    finishDone(); return;
  }
  var headers = {};
  for (var h in auth.headers) headers[h] = auth.headers[h];
  headers["X-GHA-Auto"] = "1";
  var jobs = [];
  var feed = readJSON("gha-feed-template");
  function buildJobs() {
  templates.forEach(function (t) {
    if (t.kind === "like") {
      var pool = readJSON("gha-content-ids") || [];
      var liked = readJSON("gha-liked-ids") || [];
      var fresh = pool.filter(function (id) { return liked.indexOf(id) < 0; }).slice(0, 20);
      var base = {};
      try { base = JSON.parse(t.body || "{}"); } catch (e) {}
      fresh.forEach(function (id) {
        var b = {};
        for (var k in base) b[k] = base[k];
        b.id = id;
        if (headers.customercode) b.customerCode = headers.customercode;
        jobs.push({ kind: "like", url: t.url, body: JSON.stringify(b), likeId: id });
      });
      if (!fresh.length) jobs.push({ kind: "like-none", url: "", body: "" });
    } else {
      jobs.push({ kind: t.kind, url: t.url, body: t.body || "{}", method: t.method });
    }
  });
  }
  var results = [], i = 0;
  function next() {
    if (i >= jobs.length) {
      var likes = results.filter(function (r) { return r.kind === "like" && r.ok; }).length;
      var sign = results.filter(function (r) { return r.kind === "signin"; })[0];
      var tasks = results.filter(function (r) { return r.kind === "task"; });
      var shareOk = tasks.length && tasks.every(function (r) { return r.ok; });
      var browse = Math.min(likes, 2);
      var points = (sign && sign.ok ? 1 : 0) + likes + (shareOk ? 5 : 0) + browse * 2;
      var lines = [];
      lines.push("签到：" + (sign ? (sign.ok ? "成功 +1分" : "失败" + (sign.msg ? "（" + sign.msg + "）" : "")) : "未学到，明天手动签一次"));
      lines.push("点赞：" + likes + "/5" + (likes ? " +" + likes + "分" : ""));
      lines.push("分享：" + (shareOk ? "完成 +5分" : "未完成"));
      lines.push("浏览：" + browse + "/2" + (browse ? " +" + browse * 2 + "分" : ""));
      lines.push("今日预计 +" + points + "分");
      var allOk = likes === 5 && sign && sign.ok && shareOk;
      notify("广汽本田" + (allOk ? " ✅" : " ⚠️"), lines[0], lines.slice(1).join("\n"));
      finishDone(); return;
    }
    var job = jobs[i++];
    if (job.kind === "like" && results.filter(function (r) { return r.kind === "like" && r.ok; }).length >= 5) { next(); return; }
    if (!job.url) { results.push({ kind: job.kind, status: 0, ok: false, msg: "" }); next(); return; }
    var jobHeaders = headers;
    var hostAuth = readJSON("gha-auth-" + job.url.replace(/^https?:\/\//, "").split("/")[0].replace(/[^A-Za-z0-9]/g, "_"));
    if (hostAuth && hostAuth.headers) {
      jobHeaders = {};
      for (var hh in hostAuth.headers) jobHeaders[hh] = hostAuth.headers[hh];
      jobHeaders["X-GHA-Auto"] = "1";
    }
    var fn = job.method === "GET" ? $httpClient.get : $httpClient.post;
    var opt = { url: job.url, headers: jobHeaders, timeout: 15000 };
    if (job.method !== "GET") opt.body = job.body;
    fn(opt, function (err, resp, data) {
      var status = err ? 0 : (resp && resp.status) || 0;
      if (job.kind === "like" && status === 200) {
        // 成功或已点过（取消点赞）都记入已处理，避免明天重复点同一帖
        var liked = readJSON("gha-liked-ids") || [];
        if (liked.indexOf(job.likeId) < 0) liked.push(job.likeId);
        $persistentStore.write(JSON.stringify(liked.slice(-500)), "gha-liked-ids");
      }
      var ok = status === 200, msg = "";
      try {
        var parsed = JSON.parse(data || "{}");
        if (parsed.success === false && !/已经签到|已签到/.test(parsed.message || "")) ok = false;
        msg = parsed.message || "";
        if (job.kind === "like" && !/点赞成功/.test(msg)) ok = false;
      } catch (e) {}
      results.push({ kind: job.kind, status: status, ok: ok, msg: msg });
      next();
    });
  }
  if (feed && feed.url) {
    $httpClient.post({ url: feed.url, headers: headers, body: feed.body || "{}", timeout: 15000 }, function (err, resp, data) {
      if (!err && data) {
        var ids = [];
        try {
          var records = (JSON.parse(data).data || {}).records || [];
          records.forEach(function (rec) { if (rec && rec.id && !rec.isLike) ids.push(String(rec.id)); });
        } catch (e) {}
        var pool = readJSON("gha-content-ids") || [];
        ids.forEach(function (id) { if (pool.indexOf(id) < 0) pool.push(id); });
        $persistentStore.write(JSON.stringify(pool.slice(-200)), "gha-content-ids");
      }
      buildJobs(); next();
    });
  } else { buildJobs(); next(); }
}
try { main(); } catch (e) { $done({}); }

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
  var templates = (readJSON("gha-templates") || []).filter(function (t) {
    return t.method === "POST" && !/(find|query|fetch|share|callback|memberintegral|member_action)/i.test(t.url);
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
      var fresh = pool.filter(function (id) { return liked.indexOf(id) < 0; }).slice(0, 5);
      var base = {};
      try { base = JSON.parse(t.body || "{}"); } catch (e) {}
      fresh.forEach(function (id) {
        var b = {};
        for (var k in base) b[k] = base[k];
        b.id = id;
        jobs.push({ kind: "like", url: t.url, body: JSON.stringify(b), likeId: id });
      });
      if (!fresh.length) jobs.push({ kind: "like-none", url: "", body: "" });
    } else {
      jobs.push({ kind: t.kind, url: t.url, body: t.body || "{}" });
    }
  });
  }
  var results = [], i = 0;
  function next() {
    if (i >= jobs.length) {
      var ok = results.filter(function (r) { return r.status === 200; }).length;
      var likes = results.filter(function (r) { return r.kind === "like" && r.status === 200; }).length;
      notify("广汽本田签到", "完成 " + ok + "/" + results.length + "，点赞 " + likes + "/5",
        results.map(function (r) {
          return (r.kind === "signin" ? "签到" : r.kind === "like" ? "点赞" : r.kind === "like-none" ? "点赞无新帖子" : "任务") +
            (r.status ? " HTTP " + r.status : "");
        }).join("，"));
      finishDone(); return;
    }
    var job = jobs[i++];
    if (!job.url) { results.push({ kind: job.kind, status: 0 }); next(); return; }
    var jobHeaders = headers;
    var hostAuth = readJSON("gha-auth-" + job.url.replace(/^https?:\/\//, "").split("/")[0].replace(/[^A-Za-z0-9]/g, "_"));
    if (hostAuth && hostAuth.headers) {
      jobHeaders = {};
      for (var hh in hostAuth.headers) jobHeaders[hh] = hostAuth.headers[hh];
      jobHeaders["X-GHA-Auto"] = "1";
    }
    $httpClient.post({ url: job.url, headers: jobHeaders, body: job.body, timeout: 15000 }, function (err, resp, data) {
      var status = err ? 0 : (resp && resp.status) || 0;
      if (job.kind === "like" && status === 200 && /点赞成功/.test(data || "")) {
        var liked = readJSON("gha-liked-ids") || [];
        if (liked.indexOf(job.likeId) < 0) liked.push(job.likeId);
        $persistentStore.write(JSON.stringify(liked.slice(-500)), "gha-liked-ids");
      }
      results.push({ kind: job.kind, status: status });
      next();
    });
  }
  if (feed && feed.url) {
    $httpClient.post({ url: feed.url, headers: headers, body: feed.body || "{}", timeout: 15000 }, function (err, resp, data) {
      if (!err && data) {
        var ids = data.match(/\d{16,}/g) || [];
        var pool = readJSON("gha-content-ids") || [];
        ids.forEach(function (id) { if (pool.indexOf(id) < 0) pool.push(id); });
        $persistentStore.write(JSON.stringify(pool.slice(-200)), "gha-content-ids");
      }
      buildJobs(); next();
    });
  } else { buildJobs(); next(); }
}
try { main(); } catch (e) { $done({}); }

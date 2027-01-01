// yfd-signin.js — 猿辅导每日签到 (Loon cron，每天 09:00)
// 在 09:00 签到脚本之后运行：用 yfd-capture.js 记住的登录态再请求一次
// 签到接口（已签到会返回已签到状态），把宝石数量/连续天数/第7天奖励
// 状态写入持久存储 yfd-last-signin，空间同步任务 09:02 读取。
// 连签到第7天且已学习到领取接口模板时，自动领取并写 yfd-day7-claim。
// 每周六签到后，若已学习到宝箱领取模板 yfd-chest-template，自动领取
// 周六宝箱并写 yfd-chest-claim；未学到绝不猜测调用。
// 登录态只在手机本地使用，不打印、不外传。

var SENSITIVE = /token|cookie|secret|password|authorization|passwd|phone|mobile|avatar|openid|unionid/i;

function todayStr() {
  var d = new Date();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
}

function collectFields(obj, prefix, out, depth) {
  if (depth > 6 || out.count >= 80) return;
  if (obj === null || obj === undefined) return;
  var t = typeof obj;
  if (t === "number" || t === "boolean") {
    out.fields[prefix] = obj;
    out.count += 1;
    return;
  }
  if (t === "string") {
    if (obj.length <= 80) {
      out.fields[prefix] = obj;
      out.count += 1;
    }
    return;
  }
  if (Array.isArray(obj)) {
    for (var i = 0; i < obj.length && i < 10; i++) {
      collectFields(obj[i], prefix + "[" + i + "]", out, depth + 1);
    }
    return;
  }
  if (t === "object") {
    for (var k in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      if (SENSITIVE.test(k)) continue;
      collectFields(obj[k], prefix ? prefix + "." + k : k, out, depth + 1);
    }
  }
}

function pickNumber(fields, patterns) {
  for (var i = 0; i < patterns.length; i++) {
    var best = null;
    for (var key in fields) {
      var v = fields[key];
      if (typeof v !== "number") continue;
      var leaf = key.split(".").pop().replace(/\[\d+\]$/, "");
      if (patterns[i].test(leaf) && (best === null || v > best)) best = v;
    }
    if (best !== null) return best;
  }
  return null;
}

function pickBool(fields, patterns) {
  for (var key in fields) {
    var v = fields[key];
    if (typeof v !== "boolean" || !v) continue;
    var leaf = key.split(".").pop().replace(/\[\d+\]$/, "");
    for (var i = 0; i < patterns.length; i++) {
      if (patterns[i].test(leaf)) return true;
    }
  }
  return false;
}

function readJSON(key) {
  try {
    var raw = $persistentStore.read(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    $persistentStore.write(JSON.stringify(value), key);
  } catch (e) {}
}


// 通知走自建 Bark（配置存手机本地 yfd-bark，不进仓库）；Bark 失败才回退本地通知。
var barkPending = 0;
var doneRequested = false;
function finishDone() {
  if (barkPending > 0) {
    doneRequested = true;
    setTimeout(function () { finishDone(); }, 6000);
    return;
  }
  finishDone();
}
function notify(title, subtitle, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, subtitle, body); return; }
  var text = subtitle + (body ? "，" + body : "");
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(text) + "?group=" + encodeURIComponent("猿辅导") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, subtitle, body);
    if (doneRequested && barkPending === 0) finishDone();
  });
}

function buildUrl(path, query) {
  var parts = [];
  for (var k in query) parts.push(k + "=" + query[k]);
  parts.push("timestamp=" + Date.now());
  return "https://m.yuanfudao.com" + path + "?" + parts.join("&");
}

// 周六宝箱自动领取：仅周六、仅已学到模板、每天一次。
function maybeSaturdayChest(record, auth, done) {
  if (record.httpStatus !== 200 || new Date().getDay() !== 6) { done(); return; }
  var lastChest = readJSON("yfd-chest-claim");
  if (lastChest && lastChest.date === todayStr() && lastChest.httpStatus === 200) { done(); return; }
  var template = readJSON("yfd-chest-template");
  if (!template || !template.path) {
    if (record.saturdayChestClaimable) {
      notify("猿辅导签到", "周六宝箱可领取", "在 App 里手动领一次，之后每周六脚本会自动领取");
    }
    done();
    return;
  }
  var chestHeaders = {};
  for (var h in auth.headers) chestHeaders[h] = auth.headers[h];
  chestHeaders["X-YFD-Auto-Claim"] = "1";
  $httpClient.post(
    { url: buildUrl(template.path, auth.query), headers: chestHeaders, body: template.body || "{}", timeout: 15000 },
    function (err, resp, data) {
      var out = { fields: {}, count: 0 };
      try { collectFields(JSON.parse(data || ""), "", out, 0); } catch (e) {}
      var status = err ? 0 : (resp && resp.status) || 0;
      writeJSON("yfd-chest-claim", {
        date: todayStr(), ts: Date.now(), path: template.path,
        httpStatus: status, auto: true, msg: err ? String(err) : "", fields: out.fields,
      });
      if (status === 200) notify("猿辅导签到", "周六宝箱已自动领取", "");
      else notify("猿辅导签到", "周六宝箱自动领取失败，去 App 手动领一下", "");
      done();
    }
  );
}

function finish(record, auth) {
  writeJSON("yfd-last-signin", record);
  if (record.httpStatus === 200) {
    var parts = [];
    if (record.continuousDays) parts.push("连签 " + record.continuousDays + " 天");
    if (record.gemBalance !== null && record.gemBalance !== undefined) parts.push("宝石 " + record.gemBalance);
    notify("猿辅导签到", "签到成功", parts.join("，"));
  } else {
    notify("猿辅导签到", "签到失败 HTTP " + record.httpStatus, record.msg || "");
  }

  var cycleDay = record.continuousDays ? ((record.continuousDays - 1) % 7) + 1 : 0;
  var lastClaim = readJSON("yfd-day7-claim");
  var alreadyClaimedToday =
    lastClaim && lastClaim.date === todayStr() && lastClaim.httpStatus === 200;
  if (record.httpStatus !== 200 || cycleDay !== 7 || alreadyClaimedToday) {
    maybeSaturdayChest(record, auth, function () { finishDone(); });
    return;
  }

  var template = readJSON("yfd-claim-template");
  if (!template || !template.path) {
    if (record.day7Claimable) {
      notify(
        "猿辅导签到",
        "第 7 天奖励可领取",
        "在 App 里手动领一次，之后脚本会自动领取",
      );
    }
    maybeSaturdayChest(record, auth, function () { finishDone(); });
    return;
  }

  var claimHeaders = {};
  for (var h in auth.headers) claimHeaders[h] = auth.headers[h];
  claimHeaders["X-YFD-Auto-Claim"] = "1";
  $httpClient.post(
    {
      url: buildUrl(template.path, auth.query),
      headers: claimHeaders,
      body: template.body || "{}",
      timeout: 15000,
    },
    function (err, resp, data) {
      var out = { fields: {}, count: 0 };
      try {
        collectFields(JSON.parse(data || ""), "", out, 0);
      } catch (e) {}
      var status = err ? 0 : (resp && resp.status) || 0;
      writeJSON("yfd-day7-claim", {
        date: todayStr(),
        ts: Date.now(),
        path: template.path,
        httpStatus: status,
        auto: true,
        msg: err ? String(err) : "",
        fields: out.fields,
      });
      if (status === 200) {
        notify("猿辅导签到", "第 7 天奖励已自动领取", "");
      } else {
        notify("猿辅导签到", "第 7 天奖励自动领取失败，去 App 手动领一下", "");
      }
      maybeSaturdayChest(record, auth, function () { finishDone(); });
    },
  );
}

// --- 宝石商城任务（周周分享等）解析 ---
// 从 activity-center 响应里提取活动列表，存 yfd-tasks。
// 完成判定保守：只有明确字段/文案才判完成或未完成，否则 unknown，
// 原始标量字段一并保存供同步任务判断。
function taskStatusOf(item, button) {
  var doneKeys = /^(completed|finished|done|isComplete|isCompleted|isFinished|hasShared|shared|claimed|isClaimed|received)$/i;
  var statusText = "";
  for (var k in item) {
    var v = item[k];
    if (doneKeys.test(k) && v === true) return "completed";
    if (/^(status|state|taskStatus|claimStatus|shareStatus|progressStatus)$/i.test(k) && typeof v === "string") statusText = v;
  }
  var text = (button || "") + " " + statusText;
  if (/已完成|已领取|已分享|本周已|completed|finished|claimed|done/i.test(text)) return "completed";
  if (/去分享|去完成|去领取|去邀请|去参与|未完成|待完成|uncompleted|pending|todo/i.test(text)) return "uncompleted";
  for (var k2 in item) {
    if (doneKeys.test(k2) && item[k2] === false) return "uncompleted";
  }
  return "unknown";
}

function extractTasks(parsed) {
  var tasks = [];
  function walk(node, depth) {
    if (depth > 6 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) walk(node[i], depth + 1);
      return;
    }
    if (node.activityId !== undefined && (node.activityName || node.name || node.title)) {
      var button = "";
      if (typeof node.button === "string") button = node.button;
      else if (node.button && typeof node.button === "object") {
        button = node.button.text || node.button.title || node.button.name || "";
      }
      var subTitle = "";
      if (typeof node.subTitle === "string") subTitle = node.subTitle;
      else if (node.subTitle && typeof node.subTitle === "object") {
        subTitle = node.subTitle.defaultSubTitle || node.subTitle.firstShareSubTitle || "";
      }
      var rewardGem = null;
      var raw = {};
      for (var k in node) {
        if (SENSITIVE.test(k)) continue;
        var v = node[k];
        if (typeof v === "number" || typeof v === "boolean") raw[k] = v;
        else if (typeof v === "string" && v.length <= 80) raw[k] = v;
        if (rewardGem === null && /gem|reward|diamond/i.test(k)) {
          var n = numericValue(v);
          if (n !== null && n > 0) rewardGem = n;
        }
      }
      tasks.push({
        activityId: Number(node.activityId),
        name: String(node.activityName || node.name || node.title),
        type: node.activityType || node.type || "",
        button: button,
        subTitle: subTitle,
        rewardGem: rewardGem,
        status: taskStatusOf(node, button),
        raw: raw,
      });
      return;
    }
    for (var k2 in node) {
      if (SENSITIVE.test(k2)) continue;
      walk(node[k2], depth + 1);
    }
  }
  walk(parsed, 0);
  return tasks;
}

function saveTasks(parsed, path, status) {
  if (!parsed || status !== 200) return;
  if (!/activity-center|activity|task/i.test(path || "")) return;
  var tasks = extractTasks(parsed);
  if (!tasks.length) return;
  writeJSON("yfd-tasks", {
    date: todayStr(),
    ts: Date.now(),
    path: path,
    httpStatus: status,
    tasks: tasks,
  });
}

function numericValue(v) {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return null;
}

function pickGemBalance(fields) {
  var v = pickNumber(fields, [
    /^gemBalance$/i,
    /^(gem|diamond|coin|point|score)?(balance|amount|count|total|num|number|value)$/i,
    /gem/i,
    /diamond/i,
    /balance/i,
    /coin/i,
    /point/i,
  ]);
  if (v !== null) return v;
  var best = null;
  for (var key in fields) {
    var leaf = key.split(".").pop().replace(/\[\d+\]$/, "");
    if (/^(code|status|ts|timestamp|time|id|.*Id|version|page|size|limit|offset)$/i.test(leaf)) continue;
    var n = numericValue(fields[key]);
    if (n === null || n < 0 || n > 100000000) continue;
    if (best === null || n > best) best = n;
  }
  return best;
}

// 宝石商城的 activity-center 等响应不带余额，会把 yfd-gem-api 里的
// 余额覆盖成 null；这里直接查一次余额接口（只读），结果并入签到记录。
function fetchBalance(auth, record) {
  if (record.continuousDays === null) { var prev = readJSON('yfd-last-signin'); if (prev && prev.date === record.date && prev.continuousDays) record.continuousDays = prev.continuousDays; }
  $httpClient.get(
    {
      url: buildUrl("/tutor-gem-promotion/api/gem/balance", auth.query),
      headers: auth.headers,
      timeout: 15000,
    },
    function (err, resp, data) {
      var out = { fields: {}, count: 0 };
      try {
        collectFields(JSON.parse(data || ""), "", out, 0);
      } catch (e) {}
      var status = err ? 0 : (resp && resp.status) || 0;
      if (status === 200) {
        var bal = pickGemBalance(out.fields);
        if (bal !== null) record.gemBalance = bal; // 签到返回的 gemCount 是当日奖励，不是余额
        var prev = readJSON("yfd-gem-api") || {};
        writeJSON("yfd-gem-api", {
          date: todayStr(),
          ts: Date.now(),
          path: "/tutor-gem-promotion/api/gem/balance",
          method: "GET",
          httpStatus: status,
          gemBalance: bal,
          gemBalanceTs: bal !== null ? Date.now() : prev.gemBalanceTs || null,
          continuousDays: record.continuousDays,
          day7Claimable: record.day7Claimable,
          msg: "",
          fields: out.fields,
          recentPaths: Array.isArray(prev.recentPaths) ? prev.recentPaths : [],
        });
      }
      fetchTasks(auth, record);
    },
  );
}

// 直接查一次活动中心，任务状态（周周分享等）存 yfd-tasks，
// 这样每天同步不用等用户打开商城也能更新完成/未完成。
function fetchTasks(auth, record) {
  $httpClient.get(
    {
      url: buildUrl("/tutor-gem-promotion/api/gem-mall/activity-center", auth.query),
      headers: auth.headers,
      timeout: 15000,
    },
    function (err, resp, data) {
      var parsed = null;
      try {
        parsed = JSON.parse(data || "");
      } catch (e) {}
      saveTasks(parsed, "/tutor-gem-promotion/api/gem-mall/activity-center", err ? 0 : (resp && resp.status) || 0);
      finish(record, auth);
    },
  );
}

function main() {
  var auth = readJSON("yfd-auth");
  // validDays 是账号相关的哈希参数，商城请求不带、捕获不到时，
  // 从手机本地持久存储 yfd-valid-days 兜底补上（不硬编码进仓库）。
  if (auth && auth.query && !auth.query.validDays) {
    var vd = null;
    try { vd = $persistentStore.read("yfd-valid-days"); } catch (e) {}
    if (vd) auth.query.validDays = vd;
  }
  if (!auth || !auth.headers || !auth.query) {
    writeJSON("yfd-last-signin", {
      date: todayStr(),
      ts: Date.now(),
      path: "/tutor-gem-promotion/api/sign-in/today",
      method: "POST",
      httpStatus: 0,
      gemBalance: null,
      continuousDays: null,
      day7Claimable: false,
      msg: "还没有捕获到登录态，打开一次猿辅导宝石商城即可",
      fields: {},
    });
    finishDone();
    return;
  }

  $httpClient.post(
    {
      url: buildUrl("/tutor-gem-promotion/api/sign-in/today", auth.query),
      headers: auth.headers,
      body: "{}",
      timeout: 15000,
    },
    function (err, resp, data) {
      var out = { fields: {}, count: 0 };
      try {
        collectFields(JSON.parse(data || ""), "", out, 0);
      } catch (e) {}
      var fields = out.fields;
      var msg = "";
      for (var key in fields) {
        var leaf = key.split(".").pop();
        if (/^(msg|message|errorMsg|tip)$/i.test(leaf) && typeof fields[key] === "string") {
          msg = fields[key];
          break;
        }
      }
      var rawStatus = err ? 0 : (resp && resp.status) || 0;
      var alreadySigned = /已签到/.test(msg);
      fetchBalance(auth, {
          date: todayStr(),
          ts: Date.now(),
          path: "/tutor-gem-promotion/api/sign-in/today",
          method: "POST",
          httpStatus: alreadySigned ? 200 : rawStatus,
          gemBalance: pickNumber(fields, [
            /^gemBalance$/i,
            /^balance$/i,
            /gem.*(balance|count|total|amount)/i,
            /(balance|count|total).*gem/i,
            /^gem$/i,
            /coin/i,
            /point/i,
          ]),
          continuousDays: pickNumber(fields, [
            /streakDaysInCycle/i,
            /continuous/i,
            /consecutive/i,
            /streak/i,
            /signedDays/i,
            /sign.*day/i,
            /day.*count/i,
          ]),
          day7Claimable: pickBool(fields, [
            /claimable/i,
            /canClaim/i,
            /canReceive/i,
            /receivable/i,
            /unclaimed/i,
          ]),
          saturdayChestClaimable: pickBool(fields, [
            /chest.*claimable/i,
            /canClaimChest/i,
            /chest.*canClaim/i,
            /box.*claimable/i,
            /treasure.*claimable/i,
          ]),
          msg: err ? String(err) : msg,
          fields: fields,
        },
        auth,
      );
    },
  );
}

try {
  main();
} catch (e) {
  try {
    console.log("yfd-report-cron error: " + e);
  } catch (ignored) {}
  $done({});
}

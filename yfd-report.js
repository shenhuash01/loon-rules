// yfd-report.js — 猿辅导签到/宝石上报 (Loon http-response)
// 监听 m.yuanfudao.com/tutor-gem-promotion/api/ 的响应：
//   - 签到响应 -> 持久存储 yfd-last-signin
//   - 宝石商城等其它响应 -> 持久存储 yfd-gem-api（含最近路径列表）
//   - 观察到一次手动领取第7天奖励的请求后，记住领取接口模板
//     (yfd-claim-template，只存路径/方法/body，不存 Cookie)，
//     之后连签到第7天且奖励可领时，用签到请求自身的请求头自动领取，
//     结果存 yfd-day7-claim。
//   - 周六宝箱同理：手动领一次后记住模板 yfd-chest-template，
//     之后每周六签到后自动领取，结果存 yfd-chest-claim。
//     宝箱领取接口靠路径含 chest/box/treasure 区分，未学到绝不猜测调用。
// 不存储、不外传 Cookie/token。空间侧每天 09:02 由同步任务读取上报。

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

function numericValue(v) {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return null;
}

function pickNumber(fields, patterns) {
  // Patterns are in priority order: the first pattern with any match wins,
  // so a balance field beats a reward amount or an item price.
  for (var i = 0; i < patterns.length; i++) {
    var best = null;
    for (var key in fields) {
      var v = numericValue(fields[key]);
      if (v === null) continue;
      var leaf = key.split(".").pop().replace(/\[\d+\]$/, "");
      if (patterns[i].test(leaf) && (best === null || v > best)) best = v;
    }
    if (best !== null) return best;
  }
  return null;
}

function pickGemBalance(fields, path) {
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
  // gem/balance may return a bare number under a generic key
  // (data/result/value/amount/count/total). On that endpoint only,
  // accept the largest non-negative numeric field that is not a
  // status/code/timestamp/id.
  if (/gem\/balance/i.test(path || "")) {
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

function sanitizeBody(body) {
  if (!body || typeof body !== "string" || body.length > 2000) return null;
  try {
    var parsed = JSON.parse(body);
    var clean = {};
    for (var k in parsed) {
      if (SENSITIVE.test(k)) continue;
      var v = parsed[k];
      if (typeof v === "string" && v.length > 80) continue;
      clean[k] = v;
    }
    return JSON.stringify(clean);
  } catch (e) {
    return body.length <= 500 && !SENSITIVE.test(body) ? body : null;
  }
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

function main() {
  var url = ($request && $request.url) || "";
  var method = (($request && $request.method) || "GET").toUpperCase();
  var status = ($response && $response.status) || 0;
  var path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  var query = url.indexOf("?") >= 0 ? url.split("?")[1] : "";

  var parsed = null;
  try {
    parsed = JSON.parse(($response && $response.body) || "");
  } catch (e) {}

  var out = { fields: {}, count: 0 };
  if (parsed) collectFields(parsed, "", out, 0);
  var fields = out.fields;

  // 活动中心响应 -> 任务状态（周周分享等）存 yfd-tasks
  saveTasks(parsed, path, status);

  var gemBalance = pickGemBalance(fields, path);
  var continuousDays = pickNumber(fields, [
    /streakDaysInCycle/i,
    /continuous/i,
    /consecutive/i,
    /streak/i,
    /signedDays/i,
    /sign.*day/i,
    /day.*count/i,
  ]);
  var claimable = pickBool(fields, [/claimable/i, /canClaim/i, /canReceive/i, /receivable/i, /unclaimed/i]);
  var msg = "";
  for (var key in fields) {
    var leaf = key.split(".").pop();
    if (/^(msg|message|errorMsg|tip)$/i.test(leaf) && typeof fields[key] === "string") {
      msg = fields[key];
      break;
    }
  }

  var record = {
    date: todayStr(),
    ts: Date.now(),
    path: path,
    method: method,
    httpStatus: status,
    gemBalance: gemBalance,
    continuousDays: continuousDays,
    day7Claimable: claimable,
    saturdayChestClaimable: pickBool(fields, [/chest.*claimable/i, /canClaimChest/i, /chest.*canClaim/i, /box.*claimable/i, /treasure.*claimable/i]),
    msg: msg,
    fields: fields,
  };

  var isChestClaim =
    method === "POST" && /(chest|treasure|gift-?box|magic-?box)/i.test(path) && !/sign-?in\/today/i.test(path);
  var isClaim =
    method === "POST" &&
    (/(claim|receive)/i.test(path) || (/reward/i.test(path) && !/sign-?in\/today/i.test(path)));
  var isSignin = /sign-?in/i.test(path) && !isClaim;
  var headers = ($request && $request.headers) || {};
  var isAutoClaim = !!(headers["X-YFD-Auto-Claim"] || headers["x-yfd-auto-claim"]);

  if (isChestClaim && status === 200) {
    // Learn the Saturday chest endpoint from a real (manual or auto) claim.
    writeJSON("yfd-chest-template", {
      path: path,
      method: method,
      queryKeys: query
        ? query.split("&").map(function (p) {
            return p.split("=")[0];
          })
        : [],
      body: sanitizeBody($request.body),
      learnedAt: Date.now(),
    });
    writeJSON("yfd-chest-claim", {
      date: todayStr(),
      ts: Date.now(),
      path: path,
      httpStatus: status,
      auto: isAutoClaim,
      msg: msg,
      fields: fields,
    });
  } else if (isClaim && status === 200) {
    // Learn the claim endpoint from a real (manual or auto) claim.
    writeJSON("yfd-claim-template", {
      path: path,
      method: method,
      queryKeys: query
        ? query.split("&").map(function (p) {
            return p.split("=")[0];
          })
        : [],
      body: sanitizeBody($request.body),
      learnedAt: Date.now(),
    });
    writeJSON("yfd-day7-claim", {
      date: todayStr(),
      ts: Date.now(),
      path: path,
      httpStatus: status,
      auto: isAutoClaim,
      msg: msg,
      fields: fields,
    });
  }

  if (isSignin) {
    writeJSON("yfd-last-signin", record);

    // Saturday chest auto-claim: only on Saturday, only with a learned
    // template, once per day. Runs before day-7 logic; if it fires, the
    // day-7 branch below is skipped for this response (next sign-in
    // response or the 09:02 sync script will still handle day-7).
    var chestTemplate = readJSON("yfd-chest-template");
    var lastChest = readJSON("yfd-chest-claim");
    var chestClaimedToday = lastChest && lastChest.date === todayStr() && lastChest.httpStatus === 200;
    if (status === 200 && new Date().getDay() === 6 && !chestClaimedToday && !isAutoClaim && chestTemplate && chestTemplate.path) {
      var chestHeaders = {};
      for (var ch in headers) chestHeaders[ch] = headers[ch];
      chestHeaders["X-YFD-Auto-Claim"] = "1";
      $httpClient.post(
        {
          url: "https://m.yuanfudao.com" + chestTemplate.path + (query ? "?" + query : ""),
          headers: chestHeaders,
          body: chestTemplate.body || "{}",
          timeout: 15000,
        },
        function (err, resp, data) {
          var chestFields = { fields: {}, count: 0 };
          try {
            collectFields(JSON.parse(data || ""), "", chestFields, 0);
          } catch (e) {}
          writeJSON("yfd-chest-claim", {
            date: todayStr(),
            ts: Date.now(),
            path: chestTemplate.path,
            httpStatus: err ? 0 : (resp && resp.status) || 0,
            auto: true,
            msg: err ? String(err) : "",
            fields: chestFields.fields,
          });
          if (!err && resp && resp.status === 200) {
            $notification.post("猿辅导签到", "周六宝箱已自动领取", "");
          } else {
            $notification.post("猿辅导签到", "周六宝箱自动领取失败，去 App 手动领一下", "");
          }
          $done({});
        },
      );
      return;
    }
    if (status === 200 && new Date().getDay() === 6 && !chestClaimedToday && record.saturdayChestClaimable && !(chestTemplate && chestTemplate.path)) {
      $notification.post("猿辅导签到", "周六宝箱可领取", "在 App 里手动领一次，之后每周六脚本会自动领取");
    }

    // Day-7 auto-claim: only with a learned template, once per day.
    var cycleDay = continuousDays ? ((continuousDays - 1) % 7) + 1 : 0;
    var lastClaim = readJSON("yfd-day7-claim");
    var alreadyClaimedToday = lastClaim && lastClaim.date === todayStr() && lastClaim.httpStatus === 200;
    if (status === 200 && cycleDay === 7 && !alreadyClaimedToday && !isAutoClaim) {
      var template = readJSON("yfd-claim-template");
      if (template && template.path) {
        var claimUrl = "https://m.yuanfudao.com" + template.path + (query ? "?" + query : "");
        var claimHeaders = {};
        for (var h in headers) claimHeaders[h] = headers[h];
        claimHeaders["X-YFD-Auto-Claim"] = "1";
        $httpClient.post(
          {
            url: claimUrl,
            headers: claimHeaders,
            body: template.body || "{}",
            timeout: 15000,
          },
          function (err, resp, data) {
            var claimFields = { fields: {}, count: 0 };
            try {
              collectFields(JSON.parse(data || ""), "", claimFields, 0);
            } catch (e) {}
            writeJSON("yfd-day7-claim", {
              date: todayStr(),
              ts: Date.now(),
              path: template.path,
              httpStatus: err ? 0 : (resp && resp.status) || 0,
              auto: true,
              msg: err ? String(err) : "",
              fields: claimFields.fields,
            });
            if (!err && resp && resp.status === 200) {
              $notification.post("猿辅导签到", "第 7 天奖励已自动领取", "");
            } else {
              $notification.post("猿辅导签到", "第 7 天奖励自动领取失败，去 App 手动领一下", "");
            }
            $done({});
          },
        );
        return;
      }
      if (claimable) {
        $notification.post(
          "猿辅导签到",
          "第 7 天奖励可领取",
          "在 App 里手动领一次，之后脚本会自动领取",
        );
      }
    }
  } else {
    var prev = readJSON("yfd-gem-api") || {};
    var paths = Array.isArray(prev.recentPaths) ? prev.recentPaths : [];
    paths.push({ path: path, method: method, httpStatus: status, ts: Date.now() });
    record.recentPaths = paths.slice(-20);
    // Later mall responses (activity-center etc.) often carry no balance;
    // keep the last known balance instead of overwriting it with null.
    if (record.gemBalance === null && typeof prev.gemBalance === "number") {
      record.gemBalance = prev.gemBalance;
      record.gemBalanceTs = prev.gemBalanceTs || prev.ts || null;
      record.gemBalancePath = prev.gemBalancePath || prev.path || null;
    } else if (record.gemBalance !== null) {
      record.gemBalanceTs = record.ts;
      record.gemBalancePath = path;
    }
    if (record.continuousDays === null && typeof prev.continuousDays === "number") {
      record.continuousDays = prev.continuousDays;
    }
    writeJSON("yfd-gem-api", record);
  }

  $done({});
}

try {
  main();
} catch (e) {
  try {
    console.log("yfd-report error: " + e);
  } catch (ignored) {}
  $done({});
}

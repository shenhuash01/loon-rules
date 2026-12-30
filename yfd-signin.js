// yfd-signin.js — 猿辅导每日签到 (Loon cron，每天 09:00)
// 用 yfd-capture.js 记住的登录态请求签到接口完成签到，把宝石数量/
// 连续天数/第7天奖励状态写入持久存储 yfd-last-signin，空间同步任务
// 09:02 读取。未捕获到登录态时通知打开一次宝石商城。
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
      $notification.post("猿辅导签到", "周六宝箱可领取", "在 App 里手动领一次，之后每周六脚本会自动领取");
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
      if (status === 200) $notification.post("猿辅导签到", "周六宝箱已自动领取", "");
      else $notification.post("猿辅导签到", "周六宝箱自动领取失败，去 App 手动领一下", "");
      done();
    }
  );
}

function finish(record, auth) {
  writeJSON("yfd-last-signin", record);
  if (record.httpStatus === 200) {
    var parts = [];
    if (record.continuousDays) parts.push("连签 " + record.continuousDays + " 天");
    if (record.gemBalance !== null && record.gemBalance !== undefined)
      parts.push("宝石 " + record.gemBalance);
    $notification.post("猿辅导签到", "签到成功", parts.join("，"));
  } else {
    $notification.post("猿辅导签到", "签到失败 HTTP " + record.httpStatus, record.msg || "");
  }

  var cycleDay = record.continuousDays ? ((record.continuousDays - 1) % 7) + 1 : 0;
  var lastClaim = readJSON("yfd-day7-claim");
  var alreadyClaimedToday =
    lastClaim && lastClaim.date === todayStr() && lastClaim.httpStatus === 200;
  if (record.httpStatus !== 200 || cycleDay !== 7 || alreadyClaimedToday) {
    maybeSaturdayChest(record, auth, function () { $done({}); });
    return;
  }

  var template = readJSON("yfd-claim-template");
  if (!template || !template.path) {
    if (record.day7Claimable) {
      $notification.post(
        "猿辅导签到",
        "第 7 天奖励可领取",
        "在 App 里手动领一次，之后脚本会自动领取",
      );
    }
    maybeSaturdayChest(record, auth, function () { $done({}); });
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
        $notification.post("猿辅导签到", "第 7 天奖励已自动领取", "");
      } else {
        $notification.post("猿辅导签到", "第 7 天奖励自动领取失败，去 App 手动领一下", "");
      }
      maybeSaturdayChest(record, auth, function () { $done({}); });
    },
  );
}

function main() {
  var auth = readJSON("yfd-auth");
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
    $notification.post("猿辅导签到", "还没有捕获到登录态", "打开一次猿辅导宝石商城即可自动抓取");
    $done({});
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
      finish(
        {
          date: todayStr(),
          ts: Date.now(),
          path: "/tutor-gem-promotion/api/sign-in/today",
          method: "POST",
          httpStatus: err ? 0 : (resp && resp.status) || 0,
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

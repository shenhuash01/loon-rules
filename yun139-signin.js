// yun139-signin.js — 移动云盘签到+云朵+任务 (Loon cron，每天 08:40)
// 改自 TomCatXue/MyCookieCenter ql_script/ydyp.js 的 sign 模式（签到/云朵/任务中心/翻倍/复活卡/膨胀/备份），
// 新增 exchange-watch 模式（每日 00:00/10:00/16:00，查询库存并通知，不提交兑换）。不生成抢兑风控设备指纹，不处理滑块。凭据只存手机本地。
var MARKET_BASE_URL = "https://mrp.mcloud.139.com";
var MARKET_SOURCE_ID = "1097";
var CLIENT_VERSION = "13.0.0";
var AUTH_SIGN_SECRET = "sekaMdYYLIZfbCfm";
var REFRESH_TOKEN_AES_KEY = "c7lXOigXahPnTViq";
var lines = [];
function log(s) { lines.push(String(s)); console.log(String(s)); }
function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function uuid4() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
function utf8Bytes(str) {
  var bytes = [], enc = unescape(encodeURIComponent(str));
  for (var i = 0; i < enc.length; i++) bytes.push(enc.charCodeAt(i) & 0xff);
  return bytes;
}
function b64encode(bytes) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[a >> 2] + chars[((a & 3) << 4) | (b >> 4)] +
      (i + 1 < bytes.length ? chars[((b & 15) << 2) | (c >> 6)] : "=") +
      (i + 2 < bytes.length ? chars[c & 63] : "=");
  }
  return out;
}
function b64decodeToString(b64) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var clean = String(b64 || "").replace(/[^A-Za-z0-9+/]/g, ""), bytes = [];
  for (var i = 0; i < clean.length; i += 4) {
    var a = chars.indexOf(clean[i]), b = chars.indexOf(clean[i + 1] || "A"),
        c = chars.indexOf(clean[i + 2] || "A"), d = chars.indexOf(clean[i + 3] || "A");
    bytes.push((a << 2) | (b >> 4));
    if (i + 2 < clean.length) bytes.push(((b & 15) << 4) | (c >> 2));
    if (i + 3 < clean.length) bytes.push(((c & 3) << 6) | d);
  }
  var s = "";
  bytes.forEach(function (x) { s += String.fromCharCode(x); });
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}
// MD5 (RFC 1321) 纯 JS 实现
function md5(input) {
  function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
  function add(x, y) { return (x + y) | 0; }
  var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
           4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var K = [];
  for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  var bytes = utf8Bytes(input);
  var bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (var j = 0; j < 8; j++) bytes.push(j < 4 ? (bitLen >>> (j * 8)) & 0xff : 0);
  var a0 = 0x67452301 | 0, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476 | 0;
  for (var off = 0; off < bytes.length; off += 64) {
    var M = [];
    for (var w = 0; w < 16; w++)
      M[w] = bytes[off + w * 4] | (bytes[off + w * 4 + 1] << 8) | (bytes[off + w * 4 + 2] << 16) | (bytes[off + w * 4 + 3] << 24);
    var A = a0, B = b0, C = c0, D = d0;
    for (var t = 0; t < 64; t++) {
      var F, g;
      if (t < 16) { F = (B & C) | (~B & D); g = t; }
      else if (t < 32) { F = (D & B) | (~D & C); g = (5 * t + 1) % 16; }
      else if (t < 48) { F = B ^ C ^ D; g = (3 * t + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * t) % 16; }
      var tmp = D; D = C; C = B;
      B = add(B, rl(add(add(A, F), add(K[t], M[g])), S[t]));
      A = tmp;
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
  }
  function hex(n) {
    var out = "";
    for (var i = 0; i < 4; i++) out += ("0" + ((n >>> (i * 8)) & 0xff).toString(16)).slice(-2);
    return out;
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}
function aesEncryptB64(text, key) {
  var data = new Uint8Array(utf8Bytes(text));
  var keyBytes = new Uint8Array(utf8Bytes(key));
  var res = $crypto.aes.encrypt(data, { mode: "ecb", key: keyBytes, padding: "pkcs7" });
  return b64encode(Array.prototype.slice.call(res.ciphertext));
}
function appendParams(url, params) {
  if (!params) return url;
  var q = Object.keys(params).filter(function (k) { return params[k] !== undefined && params[k] !== null; })
    .map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
  return q ? url + (url.indexOf("?") >= 0 ? "&" : "?") + q : url;
}
function requestJson(opt) {
  return new Promise(function (resolve) {
    var headers = opt.headers || {};
    if (opt.ua && !headers["User-Agent"]) headers["User-Agent"] = opt.ua;
    if (opt.cookies) {
      var ct = Object.keys(opt.cookies).filter(function (k) { return opt.cookies[k]; })
        .map(function (k) { return k + "=" + opt.cookies[k]; }).join("; ");
      if (ct) headers.Cookie = ct;
    }
    headers["X-Yun139-Auto"] = "1";
    var req = { url: appendParams(opt.url, opt.params), headers: headers, timeout: 20000 };
    if (opt.data !== undefined && opt.data !== null) req.body = JSON.stringify(opt.data);
    var fn = (opt.method || "GET").toUpperCase() === "GET" ? $httpClient.get : $httpClient.post;
    fn(req, function (err, resp, data) {
      if (err || !resp || resp.status >= 400) { resolve(null); return; }
      try { resolve(JSON.parse(data || "null")); } catch (e) { resolve(null); }
    });
  });
}
function buildAuthSignHeaders() {
  var requestId = uuid4(), timestamp = String(Date.now());
  var nonce = "";
  for (var i = 0; i < 32; i++) nonce += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return {
    "Content-Type": "application/json",
    "x-request-id": requestId, "x-timestamp": timestamp, "x-nonce": nonce,
    "x-signature": md5(AUTH_SIGN_SECRET + requestId + timestamp + nonce + AUTH_SIGN_SECRET)
  };
}
function stripTags(s) { return String(s || "").replace(/<[^>]*>/g, ""); }
function toArray(v) { return Array.isArray(v) ? v : []; }

function YP(user) {
  this.Authorization = user.Authorization;
  this.account = user.phone;
  this.deviceToken = String(user.deviceToken || "").trim();
  this.ua = String(user.ua || "").trim();
  this.marketCookies = { sensors_stay_time: String(Date.now()) };
  this.marketHeaders = {};
  var cache = readJSON("ydyp-cache") || {};
  this.cache = cache;
  this.marketDeviceId = cache.deviceId || uuid4().replace(/-/g, "").toUpperCase();
  cache.deviceId = this.marketDeviceId;
  $persistentStore.write(JSON.stringify(cache), "ydyp-cache");
  this.marketXDeviceInfo = JSON.stringify({ terminalType: "8", osVersion: "", country: "", language: "",
    timezone: "", deviceId: this.marketDeviceId, deviceName: "", appVersion: CLIENT_VERSION, appName: "", netType: "wifi" });
}
YP.prototype.buildMarketPageUrl = function (sourceId) {
  return MARKET_BASE_URL + "/portal/mobilecloud/index.html?path=newsignin&sourceid=" + (sourceId || MARKET_SOURCE_ID) + "&enableShare=1";
};
YP.prototype.buildMarketHeaders = function (extra) {
  var h = {}, k;
  for (k in this.marketHeaders) h[k] = this.marketHeaders[k];
  h.Accept = "*/*"; h.Referer = this.buildMarketPageUrl();
  h.appVersion = CLIENT_VERSION + ".0"; h.activityId = "sign_in_3";
  h.deviceId = this.marketDeviceId; h["x-DeviceInfo"] = this.marketXDeviceInfo;
  if (extra) for (k in extra) h[k] = extra[k];
  return h;
};
YP.prototype.buildDevHeaders = function (extra) {
  var h = {}, k;
  for (k in this.marketHeaders) h[k] = this.marketHeaders[k];
  if (extra) for (k in extra) h[k] = extra[k];
  if (this.deviceToken) {
    delete h.deviceId;
    h.isDeviceId = "true";
    h["x-requested-with"] = "com.chinamobile.mcloud";
  }
  return h;
};
YP.prototype.requestMarketJson = function (url, opt) {
  opt = opt || {};
  var headers = opt.dev ? this.buildDevHeaders(opt.headers) : this.buildMarketHeaders(opt.headers);
  return requestJson({ url: url, params: opt.params, data: opt.data, method: opt.method || "GET",
    headers: headers, cookies: this.marketCookies, ua: this.ua });
};
YP.prototype.refreshTokenIfNeeded = function () {
  var self = this;
  var expiresAt = Number(this.cache.expiresAt || 0);
  if (expiresAt && Date.now() < expiresAt - 5 * 24 * 3600 * 1000) return Promise.resolve(true);
  return requestJson({
    url: "https://user-njs.yun.139.com/user/auth/refreshToken",
    headers: { "Content-Type": "application/json", Authorization: this.Authorization,
      "x-yun-tid": uuid4(), "x-yun-api-version": "v1", "x-yun-module-type": "100",
      "x-yun-op-type": "1", "x-yun-app-channel": "10214200", "x-yun-client-info": "||8||||||||||||", "hcy-cool-flag": "1" },
    data: { data: aesEncryptB64(JSON.stringify({ phoneNumber: this.account }), REFRESH_TOKEN_AES_KEY) },
    method: "POST"
  }).then(function (data) {
    var ok = data && (data.success || ["0", "00", "000", "0000"].indexOf(String(data.code)) >= 0);
    var rawToken = ok && data.data && data.data.token;
    if (!rawToken) { log("Authorization刷新失败，继续用现有凭据"); return false; }
    self.Authorization = "Basic " + b64encode(utf8Bytes("pc:" + self.account + ":" + rawToken));
    var exp = Number(data.data.expireTime) || 2592000;
    self.cache.expiresAt = exp > 1e12 ? exp : Date.now() + exp * 1000;
    $persistentStore.write(JSON.stringify(self.cache), "ydyp-cache");
    var acct = readJSON("ydyp-account") || {};
    acct.Authorization = self.Authorization;
    $persistentStore.write(JSON.stringify(acct), "ydyp-account");
    log("Authorization自动刷新成功");
    return true;
  }).catch(function () { return false; });
};
YP.prototype.jwt = function () {
  var self = this;
  return requestJson({
    url: "https://orches.yun.139.com/orchestration/auth-rebuild/token/v1.0/querySpecToken",
    headers: { Authorization: this.Authorization, "Content-Type": "application/json", Accept: "*/*" },
    data: { account: this.account, toSourceId: "001005" }, method: "POST"
  }).then(function (data) {
    var token = data && data.success ? (data.data || {}).token : null;
    if (!token) { log("ck可能失效了"); return false; }
    var headers = buildAuthSignHeaders();
    headers.Accept = "*/*"; headers.Origin = MARKET_BASE_URL;
    headers.Referer = self.buildMarketPageUrl(); headers.activityid = "sign_in_3";
    headers.appversion = CLIENT_VERSION + ".0"; headers.showloading = "true";
    return requestJson({
      url: MARKET_BASE_URL + "/ycloud/auth-service/auth/tyrzLogin",
      headers: headers,
      data: { token: token, openAccount: 0, marketName: "sign_in_3", sourceId: MARKET_SOURCE_ID },
      method: "POST"
    }).then(function (res) {
      if (!res || res.code !== 0 || !res.result || !res.result.token) {
        log("JWT获取失败: " + ((res && res.msg) || "接口无响应"));
        return false;
      }
      self.marketHeaders.jwtToken = res.result.token;
      self.marketCookies.jwtToken = res.result.token;
      return true;
    });
  });
};
function todaySignState(result) {
  if (!result) return false;
  if (typeof result.todaySignIn === "boolean") return result.todaySignIn;
  var today = new Date(Date.now() + 8 * 3600 * 1000).getUTCDate();
  var item = toArray(result.cal).filter(function (d) { return d.currentMonth === 1 && Number(d.d) === today; })[0];
  if (item) return Boolean(item.s);
  return Number(result.signCount || 0) > 0;
}
YP.prototype.signin = function () {
  var self = this;
  var infoUrl = MARKET_BASE_URL + "/market/signin/page/infoV3";
  return this.requestMarketJson(infoUrl, { params: { client: "app" } }).then(function (info) {
    if (!info || info.code !== 0) { log("签到：查询失败 " + ((info && info.msg) || "")); return false; }
    if (todaySignState(info.result)) { log("签到：今日已签"); return true; }
    var params = { client: "app" };
    if (self.deviceToken) params.deviceId = self.deviceToken;
    return self.requestMarketJson(MARKET_BASE_URL + "/market/signin/page/startSignIn",
      { params: params, dev: Boolean(self.deviceToken) }).then(function (signin) {
      return self.requestMarketJson(infoUrl, { params: { client: "app" } }).then(function (latest) {
        var ok = Boolean((signin && signin.code === 0 && todaySignState(signin.result)) ||
          (latest && latest.code === 0 && todaySignState(latest.result)));
        log(ok ? "签到：成功" : "签到：失败 " + ((signin && signin.msg) || ""));
        return ok;
      });
    });
  });
};
YP.prototype.receive = function () {
  var self = this;
  var infoUrl = MARKET_BASE_URL + "/market/signin/page/infoV3";
  return this.requestMarketJson(infoUrl, { params: { client: "app" } }).then(function (info) {
    if (!info || info.code !== 0) { log("云朵：查询失败"); return; }
    var result = info.result || {};
    var records = toArray(result.receiveList);
    var claimed = 0, skipped = [];
    var chain = Promise.resolve();
    records.forEach(function (record) {
      chain = chain.then(function () {
        return self.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/page/receiveV3", {
          method: "POST",
          data: { client: "app", cloudId: record.recordId, cloudType: record.cloudType || 0,
                  deviceId: self.deviceToken || self.marketDeviceId },
          headers: { "Content-Type": "application/json", showLoading: "true" },
          dev: Boolean(self.deviceToken)
        }).then(function (receive) {
          if (receive && receive.code === 0) claimed += (receive.result && receive.result.receive) || record.cloudNum || 0;
          else if (receive) skipped.push((record.cloudNum || 0) + "朵(" + (receive.msg || receive.code) + ")");
          return sleep(300);
        });
      });
    });
    return chain.then(function () {
      return self.requestMarketJson(infoUrl, { params: { client: "app" } }).then(function (latest) {
        var total = (latest && latest.result && latest.result.total) || result.total || 0;
        var pending = (latest && latest.result && latest.result.toReceive) || result.toReceive || 0;
        log("云朵：领取 " + claimed + " 朵 / 当前 " + total + " 朵 / 待领取 " + pending + " 朵");
        if (skipped.length) log("云朵未领到：" + skipped.join("；"));
      });
    });
  });
};
YP.prototype.taskCenter = function () {
  var self = this;
  return this.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/task/taskListV3", {
    method: "POST",
    data: { marketname: "sign_in_3", client: 1, clientVersion: CLIENT_VERSION },
    headers: { "Content-Type": "application/json;charset=UTF-8" }
  }).then(function (data) {
    var tasks = data && data.code === 0 ? toArray(data.result) : [];
    if (!tasks.length) { log("任务：获取失败或无任务"); return; }
    var done = 0, manual = [];
    var chain = Promise.resolve();
    tasks.forEach(function (task) {
      if (task.state === "FINISH") return;
      var name = stripTags(task.name || "");
      var stepTypes = toArray(task.stepTypeSet || []);
      var canAuto = stepTypes.indexOf("click") >= 0 || [106, 434, 585, 319].indexOf(task.id) >= 0;
      if (!canAuto) { manual.push(name); return; }
      chain = chain.then(function () {
        var times = task.id === 319 ? 3 : 1, okCount = 0, sub = Promise.resolve();
        for (var i = 0; i < times; i++) {
          sub = sub.then(function () {
            return self.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/task/click",
              { params: { key: "task", id: task.id } }).then(function (r) {
              if (r && r.code === 0) okCount++;
              return sleep(200);
            });
          });
        }
        return sub.then(function () {
          if (okCount) { done++; log("任务「" + name + "」：已完成"); }
          else manual.push(name);
          return sleep(300);
        });
      });
    });
    return chain.then(function () {
      if (manual.length) log("需手动任务(" + manual.length + ")：" + manual.join("、"));
      log("任务中心：自动完成 " + done + " 个");
    });
  });
};
YP.prototype.extras = function () {
  var self = this;
  return this.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/page/multiple").then(function (data) {
    if (data && data.code === 0 && Number((data.result || {}).cloudCount || 0) > 0)
      log("签到翻倍：可领 " + data.result.cloudCount + " 云朵");
    return self.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/page/receiveRevivalReward",
      { method: "POST", data: {} });
  }).then(function (data) {
    if (data && data.code === 0 && Number((data.result || {}).rewardClouds || 0))
      log("复活卡：领取 " + data.result.rewardClouds + " 云朵");
    return self.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/page/taskExpansion");
  }).then(function (data) {
    var result = (data && data.result) || {};
    if (data && data.code === 0 && result.preMonthBackup && !result.curMonthBackupTaskAccept && result.acceptDate) {
      return self.requestMarketJson(MARKET_BASE_URL + "/ycloud/signin/page/receiveTaskExpansion",
        { params: { acceptDate: result.acceptDate } }).then(function (r) {
        if (r && r.code === 0) log("膨胀云朵：领取 " + ((r.result && r.result.cloudCount) || "") + " 云朵");
      });
    }
  }).then(function () {
    return self.requestMarketJson(MARKET_BASE_URL + "/market/backupgift/info");
  }).then(function (info) {
    if (!info || info.code !== 0) return self.requestMarketJson("https://caiyun.feixin.10086.cn/market/backupgift/info");
    return info;
  }).then(function (info) {
    if (!info || info.code !== 0) return;
    var state = (info.result || {}).state;
    if (state === 0) {
      return self.requestMarketJson(MARKET_BASE_URL + "/market/backupgift/receive").then(function (r) {
        if (r && r.code === 0) log("连续备份奖励：领取 " + ((r.result && (r.result.result || r.result)) || "") + " 云朵");
      });
    }
    if (state === -1) log("连续备份：本月未备份，无奖励");
  });
};
function exchangeStockItems(result) {
  if (!result || typeof result !== "object") return { valid: false, items: [] };
  var groups = Array.isArray(result) ? [result] : Object.keys(result).filter(function(k) { return Array.isArray(result[k]); }).map(function(k) { return result[k]; });
  if (!groups.length) return { valid: false, items: [] };
  var seen = Object.create(null);
  groups.forEach(function(group) {
    group.forEach(function(item) {
      if (!item || typeof item !== "object" || item.prizeId === undefined || item.prizeId === null) return;
      var id = String(item.prizeId);
      if (!/^\d+$/.test(id)) return;
      var raw = item.dailyRemainderCount;
      var parsed = (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw.trim()))) ? Number(raw) : NaN;
      var stock = Number.isFinite(parsed) && parsed >= 0 && Math.floor(parsed) === parsed ? parsed : null;
      var name = stripTags(item.prizeName || "未命名商品").replace(/[\r\n\t]/g, " ").trim().slice(0, 60);
      if (Object.prototype.hasOwnProperty.call(seen, id)) {
        if (seen[id].stock !== stock) seen[id].stock = null;
      } else seen[id] = { id: id, name: name, stock: stock };
    });
  });
  return { valid: true, items: Object.keys(seen).map(function(id) { return seen[id]; }) };
}
YP.prototype.exchangeWatch = function () {
  var self = this;
  return self.jwt().then(function (ok) {
    if (!ok) { log("抢兑查询：登录未通过，请打开移动云盘 App 更新凭据"); return false; }
    // 只使用正常登录获得的 JWT / 已捕获的 UA。不给库存检查添加新的设备指纹或验证信息。
    return requestJson({
      url: MARKET_BASE_URL + "/ycloud/signin/page/exchangeList",
      params: { client: "app", clientVersion: CLIENT_VERSION },
      headers: { Accept: "*/*", Referer: self.buildMarketPageUrl(), appVersion: CLIENT_VERSION + ".0", activityId: "sign_in_3", jwtToken: self.marketHeaders.jwtToken },
      cookies: self.marketCookies, ua: self.ua, method: "GET"
    }).then(function (data) {
      if (!data || data.code !== 0) { log("抢兑查询：接口无响应、访问限制或登录状态异常，未重试；请在 App 查看"); return false; }
      var parsed = exchangeStockItems(data.result);
      if (!parsed.valid) { log("抢兑查询：商品列表结构不明确，未判定库存"); return false; }
      var items = parsed.items, available = items.filter(function(x) { return x.stock !== null && x.stock > 0; });
      var zero = items.filter(function(x) { return x.stock === 0; }).length;
      var unknown = items.filter(function(x) { return x.stock === null; }).length;
      log("抢兑库存：显示有库存 " + available.length + " 项 / 显示无库存 " + zero + " 项 / 库存未知 " + unknown + " 项");
      available.sort(function(a,b) { return b.stock-a.stock; }).slice(0,12).forEach(function(x) { log(x.name + "（ID " + x.id + "，显示余 " + x.stock + "）"); });
      if (available.length > 12) log("另有 " + (available.length - 12) + " 项，请打开 App 查询");
      if (available.length) log("请打开移动云盘 App 手动选择并完成验证；显示库存不代表可兑换。");
      else if (unknown) log("部分商品库存字段不明确，请在 App 手动确认。");
      else if (!items.length) log("当前未返回商品。");
      return true;
    });
  });
};

YP.prototype.run = function () {
  var self = this;
  return this.refreshTokenIfNeeded().then(function () { return self.jwt(); }).then(function (ok) {
    if (!ok) { log("登录：未通过，需重新打开移动云盘抓凭据"); return false; }
    return self.signin()
      .then(function () { return self.taskCenter(); })
      .then(function () { return self.receive(); })
      .then(function () { return self.extras(); })
      .then(function () { return self.receive(); })
      .then(function () { return true; });
  });
};

var barkPending = 0, doneRequested = false;
function finishDone() {
  if (barkPending > 0) { doneRequested = true; setTimeout(function () { $done({}); }, 6000); return; }
  $done({});
}
function notify(title, body) {
  var cfg = readJSON("yfd-bark");
  if (!cfg || !cfg.base || !cfg.key) { $notification.post(title, "", body); return; }
  var url = cfg.base + "/" + cfg.key + "/" + encodeURIComponent(title) + "/" +
    encodeURIComponent(body) + "?group=" + encodeURIComponent("移动云盘") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, "", body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function main() {
  var acct = readJSON("ydyp-account");
  if (!acct || !acct.Authorization) {
    notify("移动云盘 ⚠️", "未捕获凭据，打开移动云盘 App 一次即可");
    finishDone(); return;
  }
  var raw = b64decodeToString(String(acct.Authorization).replace(/^Basic\s+/i, ""));
  var parts = raw.split(":");
  var phone = parts.length >= 3 && /^1\d{10}$/.test(parts[1]) ? parts[1] : "";
  if (!phone) {
    notify("移动云盘 ⚠️", "凭据解析失败，打开移动云盘 App 重新捕获");
    finishDone(); return;
  }
  var yp = new YP({ Authorization: acct.Authorization, phone: phone,
    deviceToken: acct.deviceToken || "", ua: acct.ua || "" });
  var watchMode = typeof $argument !== "undefined" && $argument === "exchange-watch";
  var modeTitle = watchMode ? "移动云盘抢兑库存" : "移动云盘";
  (watchMode ? yp.exchangeWatch() : yp.run()).then(function (ok) {
    notify(modeTitle + (ok ? " ✅" : " ⚠️"), lines.join("\n") || "完成");
    finishDone();
  }).catch(function (e) {
    notify(modeTitle + " ⚠️", "执行失败，请在 App 核对。" + "\n" + lines.join("\n"));
    finishDone();
  });
}
try { main(); } catch (e) { $done({}); }

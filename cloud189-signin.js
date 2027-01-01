// cloud189-signin.js — 天翼云盘签到 (Loon cron，每天 08:50)
// 按 lansepeach/Cloud189Checkin（cloud189-sdk）登录流程移植：用户名密码 RSA 加密登录，
// token 缓存手机本地自动续期，个人签到 + 容量查询。账号密码在插件参数里填，只存手机本地。
// 结果经自建 Bark 推送。
var WEB_URL = "https://cloud.189.cn", AUTH_URL = "https://open.e.189.cn", API_URL = "https://api.cloud.189.cn";
var AppID = "8025431004", AccountType = "02", ClientType = "10020";
var ReturnURL = "https://m.cloud.189.cn/zhuanti/2020/loginErrorPc/index.html";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36";
var lines = [];
function log(s) { lines.push(String(s)); console.log(String(s)); }
function readJSON(key) { try { var r = $persistentStore.read(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function utf8Bytes(str) {
  var bytes = [], enc = unescape(encodeURIComponent(str));
  for (var i = 0; i < enc.length; i++) bytes.push(enc.charCodeAt(i) & 0xff);
  return bytes;
}
function b64decodeBytes(b64) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var clean = String(b64 || "").replace(/[^A-Za-z0-9+/]/g, ""), bytes = [];
  for (var i = 0; i < clean.length; i += 4) {
    var a = chars.indexOf(clean[i]), b = chars.indexOf(clean[i + 1] || "A"),
        c = chars.indexOf(clean[i + 2] || "A"), d = chars.indexOf(clean[i + 3] || "A");
    bytes.push((a << 2) | (b >> 4));
    if (i + 2 < clean.length) bytes.push(((b & 15) << 4) | (c >> 2));
    if (i + 3 < clean.length) bytes.push(((c & 3) << 6) | d);
  }
  return bytes;
}
// 解析 RSA 公钥 (SubjectPublicKeyInfo DER) 并做 PKCS#1 v1.5 加密，输出 hex
function rsaEncryptHex(pubKeyB64, text) {
  var der = b64decodeBytes(pubKeyB64);
  var pos = 0;
  function readLen() {
    var len = der[pos++];
    if (len & 0x80) { var n = len & 0x7f; len = 0; while (n--) len = (len << 8) | der[pos++]; }
    return len;
  }
  function expect(tag) { if (der[pos++] !== tag) throw new Error("公钥解析失败"); return readLen(); }
  expect(0x30);                 // SEQUENCE (SPKI)
  var algLen = expect(0x30);    // SEQUENCE (algorithm)
  pos += algLen;
  var bitLen = expect(0x03);    // BIT STRING
  pos++;                        // unused bits
  expect(0x30);                 // SEQUENCE (RSAPublicKey)
  var modLen = expect(0x02);    // INTEGER modulus
  var modBytes = der.slice(pos, pos + modLen); pos += modLen;
  var expLen = expect(0x02);    // INTEGER exponent
  var expBytes = der.slice(pos, pos + expLen);
  function toBig(bytes) {
    var v = 0n;
    bytes.forEach(function (b) { v = (v << 8n) | BigInt(b); });
    return v;
  }
  var n = toBig(modBytes), e = toBig(expBytes);
  var k = Math.ceil(n.toString(16).length / 2);
  var msg = utf8Bytes(text);
  var psLen = k - msg.length - 3;
  var em = [0x00, 0x02];
  for (var i = 0; i < psLen; i++) { var r = 0; while (!r) r = Math.floor(Math.random() * 256); em.push(r); }
  em.push(0x00);
  em = em.concat(msg);
  var m = toBig(em), result = 1n, base = m % n, exp = e;
  while (exp > 0n) { if (exp & 1n) result = (result * base) % n; base = (base * base) % n; exp >>= 1n; }
  var hex = result.toString(16);
  while (hex.length < k * 2) hex = "0" + hex;
  return hex;
}
function request(opt) {
  return new Promise(function (resolve) {
    var headers = opt.headers || {};
    headers["User-Agent"] = UA;
    if (!headers.Accept) headers.Accept = "application/json;charset=UTF-8";
    var req = { url: opt.url, headers: headers, timeout: 20000 };
    if (opt.form) {
      req.body = Object.keys(opt.form).map(function (k) {
        return encodeURIComponent(k) + "=" + encodeURIComponent(opt.form[k]);
      }).join("&");
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else if (opt.data !== undefined) req.body = JSON.stringify(opt.data);
    var fn = (opt.method || "GET").toUpperCase() === "GET" ? $httpClient.get : $httpClient.post;
    fn(req, function (err, resp, data) {
      resolve({ err: err, status: resp && resp.status, data: data || "" });
    });
  });
}
function requestJson(opt) {
  return request(opt).then(function (r) {
    try { return JSON.parse(r.data); } catch (e) { return null; }
  });
}
function clientSuffix() {
  return "clientType=TELEPC&version=6.2&channelId=web_cloud.189.cn&rand=" + Date.now();
}
function getSessionForPC(param) {
  var qs = Object.keys(param).map(function (k) {
    return encodeURIComponent(k) + "=" + encodeURIComponent(param[k]);
  }).join("&");
  return requestJson({ url: API_URL + "/getSessionForPC.action?appId=" + AppID + "&" + clientSuffix() + "&" + qs, method: "POST" });
}
function loginByPassword(username, password) {
  return Promise.all([
    requestJson({ url: AUTH_URL + "/api/logbox/config/encryptConf.do", method: "POST" }),
    request({ url: WEB_URL + "/api/portal/unifyLoginForPC.action?appId=" + AppID +
      "&clientType=" + ClientType + "&returnURL=" + encodeURIComponent(ReturnURL) + "&timeStamp=" + Date.now() })
  ]).then(function (res) {
    var encrypt = res[0] && res[0].data;
    var html = res[1].data || "";
    var captchaToken = (html.match(/'captchaToken' value='(.+?)'/) || [])[1];
    var lt = (html.match(/lt = "(.+?)"/) || [])[1];
    var paramId = (html.match(/paramId = "(.+?)"/) || [])[1];
    var reqId = (html.match(/reqId = "(.+?)"/) || [])[1];
    if (!encrypt || !captchaToken) throw new Error("获取登录参数失败");
    var form = {
      appKey: AppID, accountType: AccountType, validateCode: "", captchaToken: captchaToken,
      dynamicCheck: "FALSE", clientType: "1", cb_SaveName: "3", isOauth2: "false",
      returnUrl: ReturnURL, paramId: paramId,
      userName: encrypt.pre + rsaEncryptHex(encrypt.pubKey, username),
      password: encrypt.pre + rsaEncryptHex(encrypt.pubKey, password)
    };
    return requestJson({
      url: AUTH_URL + "/api/logbox/oauth2/loginSubmit.do", method: "POST",
      headers: { Referer: AUTH_URL, lt: lt, REQID: reqId }, form: form
    });
  }).then(function (loginRes) {
    if (!loginRes || !loginRes.toUrl) throw new Error("登录失败：" + ((loginRes && (loginRes.msg || loginRes.message)) || "无响应"));
    return getSessionForPC({ redirectURL: loginRes.toUrl });
  });
}
function refreshSession(cache) {
  if (cache && cache.accessToken && cache.expiresIn > Date.now()) {
    return getSessionForPC({ accessToken: cache.accessToken }).catch(function () { return null; });
  }
  if (cache && cache.refreshToken) {
    return requestJson({
      url: AUTH_URL + "/api/oauth2/refreshToken.do", method: "POST",
      form: { clientId: AppID, refreshToken: cache.refreshToken, grantType: "refresh_token", format: "json" }
    }).then(function (res) {
      if (!res || !res.accessToken) return null;
      cache.accessToken = res.accessToken;
      cache.refreshToken = res.refreshToken || cache.refreshToken;
      cache.expiresIn = Date.now() + (Number(res.expiresIn) || 0) * 1000;
      $persistentStore.write(JSON.stringify(cache), "cloud189-token");
      return getSessionForPC({ accessToken: res.accessToken });
    }).catch(function () { return null; });
  }
  return Promise.resolve(null);
}
function fmtGB(bytes) {
  var gb = Number(bytes) / 1024 / 1024 / 1024;
  return isFinite(gb) ? gb.toFixed(2) + "GB" : "?";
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
    encodeURIComponent(body) + "?group=" + encodeURIComponent("天翼云盘") + "&ttl=600";
  barkPending += 1;
  $httpClient.get({ url: url, timeout: 10000 }, function (err, resp) {
    barkPending -= 1;
    if (err || !resp || resp.status !== 200) $notification.post(title, "", body);
    if (doneRequested && barkPending === 0) $done({});
  });
}
function parseArgument() {
  var arg = typeof $argument !== "undefined" ? $argument : "";
  if (Array.isArray(arg)) return { username: arg[0], password: arg[1] };
  if (arg && typeof arg === "object") return arg;
  var out = {};
  String(arg || "").split("&").forEach(function (pair) {
    var idx = pair.indexOf("=");
    if (idx > 0) out[pair.slice(0, idx)] = decodeURIComponent(pair.slice(idx + 1));
  });
  return out;
}
function main() {
  var args = parseArgument();
  var username = String(args.username || "").trim();
  var password = String(args.password || "");
  var cache = readJSON("cloud189-token") || {};
  refreshSession(cache).then(function (session) {
    if (session && session.sessionKey) return session;
    if (!username || !password) throw new Error("未填用户名密码（在插件参数里填）");
    return loginByPassword(username, password).then(function (s) {
      if (!s || !s.sessionKey) throw new Error("登录失败，未拿到 sessionKey");
      cache.accessToken = s.accessToken || cache.accessToken;
      cache.refreshToken = s.refreshToken || cache.refreshToken;
      if (s.expiresIn) cache.expiresIn = Date.now() + Number(s.expiresIn) * 1000;
      $persistentStore.write(JSON.stringify(cache), "cloud189-token");
      return s;
    });
  }).then(function (session) {
    var sk = encodeURIComponent(session.sessionKey);
    return requestJson({
      url: WEB_URL + "/mkt/userSign.action?rand=" + Date.now() +
        "&clientType=TELEANDROID&version=9.0.6&model=KB2000&sessionKey=" + sk,
      headers: { Referer: WEB_URL + "/web/main/" }
    }).then(function (sign) {
      if (sign && (sign.isSign === true || sign.isSign === "true"))
        log("签到：成功" + (sign.netdiskBonus ? " +" + sign.netdiskBonus + "MB" : ""));
      else if (sign && sign.errorCode) log("签到：失败 " + (sign.errorMsg || sign.errorCode));
      else log("签到：" + JSON.stringify(sign || {}).slice(0, 120));
      return requestJson({
        url: WEB_URL + "/api/portal/getUserSizeInfo.action?sessionKey=" + sk,
        headers: { Referer: WEB_URL + "/web/main/" }
      });
    }).then(function (size) {
      if (size && size.cloudCapacityInfo) {
        var c = size.cloudCapacityInfo;
        log("个人容量：" + fmtGB(c.usedSize) + " / " + fmtGB(c.totalSize));
      }
      if (size && size.familyCapacityInfo) {
        var f = size.familyCapacityInfo;
        log("家庭容量：" + fmtGB(f.usedSize) + " / " + fmtGB(f.totalSize));
      }
      notify("天翼云盘 ✅", lines.join("\n"));
      finishDone();
    });
  }).catch(function (e) {
    notify("天翼云盘 ⚠️", "失败：" + e.message + (lines.length ? "\n" + lines.join("\n") : ""));
    finishDone();
  });
}
try { main(); } catch (e) { $done({}); }

// 全球通星动日：WPS 超级会员月卡，定时单次申请（北京时间）。
// 仅用于本人已登录且已阅读同意活动规则的账号；不绕过验证、限额或风控。
// Cookie 不写日志、不进入通知，仅存本机并发送给原中国移动域名。
(function () {
  'use strict';
  const KEY = 'qqt_cookie';
  const PHASE_KEY = 'qqt_wps_observed_phase';
  const DONE_KEY = 'qqt_wps_done_month';
  const TRY_KEY = 'qqt_wps_attempt_day_v2';
  const BASE = 'https://qqt.cmicrwx.cn/2016tyjf/xhmqqthy';
  const PAGE = BASE + '/res/wap/xdrNormal.html';
  const TITLE = '全球通星动日 · WPS';
  const LIST = '/normal/normalNewProdList';
  const CLAIM = '/normal/initNormalNewQy'; // 保留用户原 qqt-wps.js 的请求；是否仍为最终领取接口需真机核实。
  let finished = false;
  function finish(info, body) {
    if (finished) return;
    finished = true;
    if (info) $notification.post(TITLE, info, body || '', {openUrl: PAGE});
    $done();
  }
  function cnTime() {
    const t = new Date(Date.now() + 8 * 3600000);
    return {month: t.getUTCFullYear()+'-'+(t.getUTCMonth()+1), day:t.toISOString().slice(0,10), hour:t.getUTCHours(), minute:t.getUTCMinutes()};
  }
  function bool(v) {
    if (v===true || v===1 || v==='1' || v==='true') return true;
    if (v===false || v===0 || v==='0' || v==='false') return false;
    return null;
  }
  function readList(data, phase) {
    const j = JSON.parse(data);
    if (!j || String(j.status) !== '1' || !j.data || !Array.isArray(j.data.prodList) || String(j.data.phase) !== phase) throw new Error('列表或活动批次未确认');
    return j.data.prodList;
  }
  function getTarget(list) {
    const matches = list.filter(p => p && typeof p.qyName === 'string' && /WPS/i.test(p.qyName) && /超级会员/.test(p.qyName) && /月卡|月度|一个月|1个月|30天/.test(p.qyName));
    return matches.length===1 ? matches[0] : null;
  }
  function stock(p) {
    // 查询版返回 stock；兼容历史 surplusNum / stockNum。
    // 多字段若冲突或格式异常，宁可不申请，不把未知库存当有库存。
    const fields = ['stock', 'surplusNum', 'stockNum'].filter(k => p[k] != null && p[k] !== '');
    if (!fields.length) return null;
    const values = fields.map(k => {
      const raw = p[k];
      if ((typeof raw !== 'number' && typeof raw !== 'string') || !/^\d+$/.test(String(raw).trim())) return null;
      const n = Number(raw);
      return Number.isSafeInteger(n) && n >= 0 ? n : null;
    });
    return values.every(n => n !== null && n === values[0]) ? values[0] : null;
  }
  if (typeof $request !== 'undefined' && $request && typeof $request.url === 'string') {
    // 仅捕获活动库存请求；不拦截、不修改活动原始请求。
    if ($request.url.indexOf(BASE + LIST + '?') === 0 && $request.headers) {
      // 只保存正常官方页面观察到的独立批次号，不保存完整查询串。
      const phaseMatch = $request.url.match(/[?&]phase=(\d{1,4})(?:&|$)/);
      if (phaseMatch) $persistentStore.write(phaseMatch[1], PHASE_KEY);
      const h = $request.headers;
      const k = Object.keys(h).find(n => n.toLowerCase() === 'cookie');
      const cookie = k ? h[k] : '';
      if (typeof cookie === 'string' && cookie.length > 50 && cookie !== $persistentStore.read(KEY)) {
        $persistentStore.write(cookie, KEY);
        $notification.post(TITLE, '登录会话已保存', '仅保存在本机。', {openUrl: PAGE});
      }
    }
    $done({}); return;
  }
  const t = cnTime();
  if ($persistentStore.read(DONE_KEY) === t.month) {finish(); return;}
  const mode = typeof $argument === 'string' ? $argument : 'claim';
  const auto = mode === 'claim';
  if (auto && (t.hour !== 10 || t.minute !== 0)) {finish('未在10:00执行', '未发起领取；可打开活动页手动领取。'); return;}
  if (auto && $persistentStore.read(TRY_KEY) === t.day) {finish('当天已提交过一次', '请查看官方领取记录，不重复申请。'); return;}
  const cookie = $persistentStore.read(KEY);
  if (!cookie) {finish('需要登录', '请在中国移动 App 打开全球通星动日专区，刷新权益列表。'); return;}
  const phase = $persistentStore.read(PHASE_KEY);
  if (typeof phase !== 'string' || !/^\d{1,4}$/.test(phase)) {finish('活动批次未确认','请刷新官方权益列表；本次不提交。'); return;}
  function opts(path) {
    return {url:BASE+path, headers:{Cookie:cookie, 'X-Requested-With':'XMLHttpRequest', Referer:PAGE}, timeout:8000, 'auto-redirect':false, 'auto-cookie':false, insecure:false};
  }
  function requestList(cb) {
    $httpClient.get(opts(LIST+'?phase='+encodeURIComponent(phase)), (err,r,data) => {
      if (err || !r || Number(r.status)!==200) {cb(null); return;}
      try {cb(readList(data, phase));} catch (e) {cb(null);}
    });
  }
  requestList(list => {
    if (!list) {finish('查询失败', '登录可能失效或接口异常，请打开官方页面检查；没有发起领取。'); return;}
    const p=getTarget(list);
    if (!p) {finish('未找到唯一 WPS 超级会员月卡', '权益名称或活动可能变化，未发起领取。'); return;}
    // 原脚本使用 isOwn 判断已领；不能将字符串 "false" 当真值。
    const own=bool(p.isOwn);
    if (own===true) {$persistentStore.write(t.month,DONE_KEY); finish('服务器显示已领取', p.qyName+'；本月停止自动申请，详情请查看领取记录。'); return;}
    if (own===null) {finish('领取状态不明确', '未发起领取，请查看官方页面。'); return;}
    const n=stock(p);
    if (!auto) {finish('库存 '+(n===null?'未知':n), p.qyName+'，10:00刷新。'); return;}
    if (n===null || n===0) {finish(n===0?'WPS 当前无库存':'库存字段不明确', '未发起领取；可在官方页面复核。'); return;}
    if (p.id == null || !/^\d+$/.test(String(p.id))) {finish('商品编号异常','未发起领取。'); return;}
    // 在提交前持久化去重；即使超时也不重试，以避免重复消费月度权益。
    if (!$persistentStore.write(t.day, TRY_KEY)) {finish('本机去重状态写入失败','未发起领取。'); return;}
    const opt=opts(CLAIM);
    opt.headers['Content-Type']='application/x-www-form-urlencoded';
    opt.body='productId='+encodeURIComponent(String(p.id))+'&isRandom=0&channelCode=75442&sourece=';
    $httpClient.post(opt,(err,r,data)=>{
      // 遇到风控、验证、权限或网络问题不重复请求、不跳过确认步骤。
      if (err || !r || Number(r.status)!==200) {finish('申请结果未确认','未重试，请查看官方领取记录。'); return;}
      let result;
      try {result=JSON.parse(data);} catch(e) {finish('申请回复格式异常','未重试，请查看官方领取记录。'); return;}
      const message=typeof result.msg==='string'?result.msg:'';
      if (/活动火爆|售罄|无库存|繁忙|稍后再试|刷新后再试/.test(message)) {finish('本次申请未成功','服务器提示繁忙或库存不足，今天不再提交。'); return;}
      if (/验证|验证码|风控|频繁|登录|同意|确认|协议|拒绝|违规/.test(message)) {finish('需要在官方页面确认','未重试，也不绕过页面提示。'); return;}
      // 不把“成功”字样当作已领取；重新查询同一个权益的 isOwn 状态。
      requestList(verify => {
        const same=verify && verify.find(q=>q && String(q.id)===String(p.id) && q.qyName===p.qyName);
        if (same && bool(same.isOwn)===true) {
          $persistentStore.write(t.month,DONE_KEY);
          finish('领取状态已更新',p.qyName+'；服务器显示已领取，会员到账以官方领取记录为准。');
        } else {
          finish('已提交，领取尚未证实','今天不再重复申请；请查看官方领取记录。');
        }
      });
    });
  });
})();

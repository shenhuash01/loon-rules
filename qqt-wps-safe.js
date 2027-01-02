// 全球通星动日：WPS 超级会员月卡，定时申请，繁忙或超时最多重跑一次（北京时间）。
// 仅用于本人已登录且已阅读同意活动规则的账号；不绕过验证、限额或风控。
// Cookie 不写日志、不进入通知，仅存本机并发送给原中国移动域名。
(function () {
  'use strict';
  const KEY = 'qqt_cookie';
  const PHASE_KEY = 'qqt_wps_observed_phase';
  const DONE_KEY = 'qqt_wps_done_month';
  const BASE = 'https://qqt.cmicrwx.cn/2016tyjf/xhmqqthy';
  const PAGE = BASE + '/res/wap/xdrNormal.html';
  const TITLE = '全球通星动日 · WPS';
  const LIST = '/normal/normalNewProdList';
  const CLAIM = '/normal/initNormalNewQy'; // 保留用户原 qqt-wps.js 的请求；是否仍为最终领取接口需真机核实。
  let finished = false, attempts = 0;
  let inventory = '未查询';
  const started = new Date(Date.now()+8*3600000).toISOString().slice(11,19);
  function recordStock(n, stage) {
    inventory = (n === null ? '未知' : n+' 份')+'（'+stage+'）';
  }
  function finish(info, body) {
    if (finished) return;
    finished = true;
    const summary = [
      '📦 库存：'+inventory,
      '🔄 本次提交：'+attempts+' 次',
      '🕙 开始时间：'+started+'（北京时间）',
      body
    ].filter(Boolean).join('\n');
    $notification.post(TITLE, 'WPS 超级会员月卡 · '+info, summary, {openUrl: PAGE});
    $done();
  }
  function cnTime() {
    const t = new Date(Date.now() + 8 * 3600000);
    return {month: t.getUTCFullYear()+'-'+(t.getUTCMonth()+1), day:t.toISOString().slice(0,10)};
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
  if ($persistentStore.read(DONE_KEY) === t.month) {finish('本月已领取','根据本机记录，已跳过查询和申请。'); return;}
  const mode = typeof $argument === 'string' ? $argument : 'claim';
  const auto = mode === 'claim';
  const cookie = $persistentStore.read(KEY);
  if (!cookie) {finish('需要登录', '请在中国移动 App 打开全球通星动日专区，刷新权益列表。'); return;}
  const phase = $persistentStore.read(PHASE_KEY);
  if (typeof phase !== 'string' || !/^\d{1,4}$/.test(phase)) {finish('活动批次未确认','请刷新官方权益列表；本次不提交。'); return;}
  function opts(path) {
    return {url:BASE+path, headers:{Cookie:cookie, 'X-Requested-With':'XMLHttpRequest', Referer:PAGE}, timeout:5500, 'auto-redirect':false, 'auto-cookie':false, insecure:false};
  }
  function requestList(cb) {
    if (inventory==='未查询') inventory='未知';
    $httpClient.get(opts(LIST+'?phase='+encodeURIComponent(phase)), (err,r,data) => {
      if (err || !r || Number(r.status)!==200) {cb(null); return;}
      let list; try {list=readList(data,phase);} catch(e) {cb(null);return;} cb(list);
    });
  }
  let retryId = null;
  function check(list, second) {
    if (!second && (!list || list.length === 0)) {
      setTimeout(() => requestList(next => check(next,true)), 1200);
      return;
    }
    if (!list) {finish('查询失败', '登录可能失效或接口异常，请打开官方页面检查；本轮未提交。'); return;}
    const p=getTarget(list);
    if (retryId!==null && (!p || String(p.id)!==retryId)) {
      finish('重跑停止','无法确认原商品，请核对领取记录。'); return;
    }
    if (!p) {finish('未找到唯一 WPS 超级会员月卡', '权益名称或活动可能变化，本轮未提交。'); return;}
    // 原脚本使用 isOwn 判断已领；不能将字符串 "false" 当真值。
    const n=stock(p);
    recordStock(n, attempts ? '重试前' : '列表查询');
    const own=bool(p.isOwn);
    if (own===true) {$persistentStore.write(t.month,DONE_KEY); finish('服务器显示已领取', p.qyName+'；本月停止自动申请，详情请查看领取记录。'); return;}
    if (own===null) {finish('领取状态不明确', '本轮未提交，请查看官方页面。'); return;}

    if (!auto) {finish('仅查询库存'); return;}
    if (n===0 && !second) {
      setTimeout(() => requestList(next => check(next,true)), 1200);
      return;
    }
    if (n===null || n===0) {finish(n===0?'WPS 当前无库存':'库存字段不明确', '本轮未提交；可在官方页面复核。'); return;}
    if (p.id == null || !/^\d+$/.test(String(p.id))) {finish('商品编号异常','本轮未提交。'); return;}
    const opt=opts(CLAIM);
    opt.headers['Content-Type']='application/x-www-form-urlencoded';
    opt.body='productId='+encodeURIComponent(String(p.id))+'&isRandom=0&channelCode=75442&sourece=';
    attempts++;
    $httpClient.post(opt,(err,r,data)=>{
      let result;
      if (data) {
        try {result=JSON.parse(data);} catch(e) {}
      }
      const message=result && typeof result.msg==='string'?result.msg:'';
      if (/验证|验证码|风控|频繁|登录|同意|确认|协议|拒绝|违规/.test(message) || (r && [401,403,429].includes(Number(r.status)))) {
        finish('需要在官方页面确认','请检查登录、验证或请求限制。'); return;
      }
      const status=Number(r && r.status);
      if (/售罄|无库存|已抢完|已领完/.test(message)) {
        finish('库存不足','本次停止。'); return;
      }
      const timedOut=[408,504].includes(status) || /超时|time[ _-]*out|timed out|-1001/i.test([err,err && err.message,err && err.code,message].join(' '));
      const busy=/活动火爆|繁忙|忙碌|稍后再试|刷新后再试/.test(message) || status===503;
      const waitHeader=Object.keys((r && r.headers)||{}).some(k=>k.toLowerCase()==='retry-after');
      if ((busy || timedOut) && retryId===null && !waitHeader && !/已领取|成功|处理中|受理中/.test(message)) {
        retryId=String(p.id);
        setTimeout(()=>requestList(next=>check(next,true)),timedOut?3000:1500);
        return;
      }
      // 最后仅核实结果。
      requestList(verify => {
        const same=verify && verify.find(q=>q && String(q.id)===String(p.id) && q.qyName===p.qyName);
        if (same && stock(same)!==null) recordStock(stock(same),'提交后复查');
        if (same && bool(same.isOwn)===true) {
          $persistentStore.write(t.month,DONE_KEY);
          finish('服务器显示已领取',p.qyName+'；服务器显示已领取，会员到账以官方领取记录为准。');
        } else {
          finish('申请结果尚未证实','本次不再提交，请在下次触发前核对官方记录。');
        }
      });
    });
  }
  requestList(list => check(list,false));
})();

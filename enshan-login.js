/*
 * 恩山论坛每日登录奖励（Loon）
 * 按论坛当前积分规则：每日登录最多奖励1恩山币。
 * 不请求旧签到接口，不提交POST，不绕过人机验证；只使用本人会话。
 * Cookie 保存在 Loon 本机，无第三方传输、无日志泄露。
 */
(function () {
  "use strict";
  const TITLE="恩山论坛每日登录";
  const PAGE="https://www.right.com.cn/forum/home.php?mod=spacecp&ac=credit&op=log";
  const SESSION="enshan.login.session.v1", DAY="enshan.login.day.v1";
  const CAPTURE=/^https:\/\/www\.right\.com\.cn\/forum\/home\.php\?mod=spacecp&ac=credit&(?:op=(?:log|rule|base)|showcredit=1)$/i;
  let ended=false;
  function barkTarget(){
    const arg=typeof $argument!=="undefined"&&$argument&&typeof $argument==="object"?$argument:{};
    const raw=typeof arg.bark_url==="string"?arg.bark_url.trim():"";
    if(!raw||raw==="未配置")return "";
    // 完整模板以 /title/body?group=...&ttl=... 结尾；明文 HTTP 仅允许 Tailscale CGNAT 私有地址。
    const m=/^(https?):\/\/([A-Za-z0-9.-]+)(?::([0-9]{1,5}))?\/[A-Za-z0-9_-]+\/title\/body\?group=[A-Za-z0-9_.-]+&ttl=[0-9]{1,6}$/.exec(raw);
    if(!m)return "";
    if(m[1]==="http"&&!/^100\.(?:6[4-9]|[789][0-9]|1[01][0-9]|12[0-7])\.(?:[0-9]{1,3})\.(?:[0-9]{1,3})$/.test(m[2]))return "";
    if(m[3]&&(Number(m[3])<1||Number(m[3])>65535))return "";
    return raw;
  }
  function finish(msg, pass, notify=true) {
    if(ended)return; ended=true;
    if(msg){console.log(TITLE+"："+msg);if(notify){try{$notification.post(TITLE,"",msg,{openUrl:PAGE});}catch(_){}}}
    // 仅定时任务或手动 Bark 测试推送；浏览器抓取会话时绝不发送网络通知。
    const target=!pass&&notify&&msg?barkTarget():"";
    if(!target){if(pass)$done({});else $done();return;}
    const url=target.replace("/title/body?", "/"+encodeURIComponent(TITLE)+"/"+encodeURIComponent(msg)+"?");
    try{
      $httpClient.get({url,timeout:5000,node:"DIRECT","auto-redirect":false,"auto-cookie":false,insecure:false},(err,res,body)=>{
        let ok=false;
        try{const j=JSON.parse(String(body||""));ok=!err&&Number(res&&res.status)===200&&Number(j.code)===200;}catch(_){}
        console.log(TITLE+"："+(ok?"Bark推送成功":"Bark推送未确认（不重试）"));
        $done();
      });
    }catch(_){console.log(TITLE+"：Bark推送未确认（不重试）");$done();}
  }
  function header(h,name){const k=Object.keys(h||{}).find(k=>k.toLowerCase()===name.toLowerCase());return k&&typeof h[k]==="string"?h[k]:"";}
  function day(){return new Date(Date.now()+8*3600000).toISOString().slice(0,10);}
  function read(k){try{return String($persistentStore.read(k)||"");}catch(_){return "";}}
  function save(v,k){return $persistentStore.write(v,k)===true;}
  function sessionCookie(s){
    if(typeof s!=="string"||/[\r\n]/.test(s))return "";
    const cookies=s.split(";").map(v=>v.trim()).filter(v=>/^[A-Za-z0-9_]+_(?:auth|saltkey|sid)=[\x21-\x7e]+$/.test(v));
    if(!cookies.some(c=>/_auth=.+/.test(c))||!cookies.some(c=>/_saltkey=.+/.test(c)))return "";
    return cookies.join("; ");
  }
  function text(html){
    return String(html||"").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
      .replace(/<!--[\s\S]*?-->/g," ").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/\s+/g," ").trim();
  }
  function challenge(html,st){
    return st===403||st===429||/CF_APP_WAF|waf-nc-h5-mask/i.test(html)||
      /滑动验证页面|请完成以下操作.{0,12}验证您是真人|人机验证|访问受限|安全验证|请求过于频繁|请完成验证/.test(text(html));
  }
  function logged(html){return /\bdiscuz_uid\s*=\s*['"]?[1-9]\d*/i.test(html)||/action=logout(?:&amp;|&|["'])/i.test(html);}
  function reward(html,date){
    // 只确认积分流水中同一行的奖励类型、币值、日期，不根据积分总额猜测。
    const rows=String(html||"").match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)||[];
    return rows.some(row=>{
      const cells=(row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi)||[]).map(text);
      return cells.some(c=>c==="每天登录"||c==="每日签到奖励") &&
        cells.some(c=>/^恩山币\s*[+＋]\s*1$/.test(c)) &&
        cells.some(c=>c===date||c.startsWith(date+" "));
    });
  }
  function state(html,st){
    if(challenge(html,st))return "challenge";
    if(st===401||(st>=300&&st<400))return "login";
    if(st!==200||typeof html!=="string")return "http";
    if(!logged(html))return "login";
    return "ok";
  }
  function mark(result){return save(JSON.stringify({day:day(),result}),DAY);}
  function last(){try{const m=JSON.parse(read(DAY));return m&&m.day===day()?m:null;}catch(_){return null;}}
  function capture(){
    try{
      if(!CAPTURE.test(String($request.url||""))||String($request.method||"GET").toUpperCase()!=="GET")return finish("",true,false);
      const html=typeof $response.body==="string"?$response.body:"",st=Number($response.status||0);
      if(state(html,st)!=="ok")return finish("",true,false);
      const c=sessionCookie(header($request.headers,"Cookie"));
      if(!c)return finish("登录会话未识别。请在 Safari 正常登录后打开积分记录。",true);
      const ua=header($request.headers,"User-Agent"), value=JSON.stringify({cookie:c,ua}), prior=read(SESSION);
      if(!save(value,SESSION))return finish("无法保存会话，自动任务未准备好。",true);
      if(reward(html,day()))mark("confirmed");
      if(prior!==value)return finish("本机登录会话已保存。"+(reward(html,day())?"今日1恩山币已核实。":"每日08:25自动检查。"),true);
      finish("",true,false);
    }catch(_){finish("会话保存异常，原网页不受影响。",true);}
  }
  function run(){
    let sess;try{sess=JSON.parse(read(SESSION));}catch(_){}
    const cookie=sess&&sessionCookie(sess.cookie);
    if(!cookie)return finish("请先在本设备 Safari 登录论坛，并打开积分记录。");
    const prior=last();
    if(prior)return finish(prior.result==="confirmed"?"今天1恩山币已核实，无需重复访问。":"今天已经检查过，未核实奖励；请手动打开积分记录，不自动重试。");
    if(!mark("attempted"))return finish("本地记录写入失败，停止访问。");
    const headers={"Cookie":cookie,"Accept":"text/html,application/xhtml+xml"};
    if(sess.ua&&!/[\r\n]/.test(sess.ua))headers["User-Agent"]=sess.ua;
    $httpClient.get({url:PAGE,headers,timeout:15000,"auto-redirect":false,"auto-cookie":false,insecure:false},(e,r,data)=>{
      if(e||!r)return finish("网络失败，今日不自动重试。");
      const st=Number(r.status||0),html=typeof data==="string"?data:"";
      switch(state(html,st)){
        case "challenge":return finish("论坛要求人机验证或限制访问，请在 Safari 手动处理；不会绕过验证。");
        case "login":return finish("未确认登录态，请重新登录并打开积分记录以更新会话。");
        case "http":return finish("积分记录返回异常（HTTP "+st+"），未核实奖励。");
      }
      if(reward(html,day())){mark("confirmed");return finish("今日已核实：获得1恩山币。");}
      finish("已正常访问论坛，但流水尚未确认今日1恩山币；不重复访问，请手动查看。");
    });
  }
  try{
    if(typeof $request!=="undefined"&&typeof $response!=="undefined")capture();
    else if(typeof $script!=="undefined"&&$script.name==="恩山-Bark测试"){
      if(!barkTarget())return finish("Bark链接尚未正确配置。");
      finish("Bark通知测试：此消息不执行签到。");
    }
    else if(typeof $argument!=="undefined"&&$argument==="clear"){$persistentStore.write(undefined,SESSION);finish("已清除本机登录会话，保留当日检查记录。");}
    else run();
  }catch(_){finish("脚本异常，未核实奖励；不会自动重试。",typeof $response!=="undefined");}
})();


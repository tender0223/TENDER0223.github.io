/**
 * 博客游客评论系统
 * - 存储：LeanCloud（游客免登录，所有人可见）
 * - 通知：评论提交成功后调用 Qmsg 酱推送 QQ 消息
 * - 接入：Fluid 主题 custom_js 全站尾部加载，组件自动判断文章页并挂载
 * 由 WorkBuddy 生成，2026-11
 */
(function () {
  'use strict';

  // ==================== 配置区 ====================
  var CONFIG = {
    lc: {
      appId: '__LC_APPID__',
      appKey: '__LC_APPKEY__',
      serverURL: '__LC_SERVER__'
    },
    qmsg: {
      // Qmsg 酱推送地址（key 放在前端意味着看到页面的人理论上可以借此给你发消息，
      // 但无法读取你的任何消息；如介意可关闭）
      url: 'https://qmsg.zendee.cn/v3/send/f7f64d58deb3043c63d0c6f24d0821b9c349729a',
      enabled: true,
      blogName: '温柔目送的博客'
    },
    pageSize: 10,      // 每页评论数
    cooldownMs: 60000, // 两条评论的最小间隔
    maxLen: 500        // 评论内容最大长度
  };
  // ================================================

  var CDN_LIST = [
    'https://cdn.jsdelivr.net/npm/leancloud-storage@4.15.2/dist/av-min.js',
    'https://unpkg.com/leancloud-storage@4.15.2/dist/av-min.js',
    'https://cdn.bootcdn.net/ajax/libs/leancloud-storage/4.15.2/av-min.js'
  ];

  function isConfigured() {
    return CONFIG.lc.appId && CONFIG.lc.appKey && CONFIG.lc.serverURL &&
      CONFIG.lc.appId.indexOf('__') !== 0;
  }

  // ---------- 精简 md5（用于邮箱头像哈希，Cravatar/Gravatar 兼容） ----------
  var md5 = (function () {
    function toBytes(str) {
      var bytes = [], len = str.length;
      for (var i = 0; i < len; i++) {
        var c = str.charCodeAt(i);
        if (c < 128) bytes.push(c);
        else if (c < 2048) bytes.push(192 | (c >> 6), 128 | (c & 63));
        else if (c < 55296 || c >= 57344) {
          bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
        } else { // 代理对
          i++;
          var c2 = str.charCodeAt(i);
          c = 65536 + ((c & 1023) << 10) + (c2 & 1023);
          bytes.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63));
        }
      }
      return bytes;
    }
    function toHex(n) {
      var s = '';
      for (var j = 0; j < 4; j++) s += ((n >> (j * 8 + 4)) & 15).toString(16) + ((n >> (j * 8)) & 15).toString(16);
      return s;
    }
    function add32(a, b) { return (a + b) & 4294967295; }
    function cmn(q, a, b, x, s, t) { a = add32(add32(a, q), add32(x, t)); return add32((a << s) | (a >>> (32 - s)), b); }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }

    return function (str) {
      var bytes = toBytes(str);
      var origLen = bytes.length;
      bytes.push(128);
      while (bytes.length % 64 !== 56) bytes.push(0);
      var lenBits = origLen * 8;
      for (var i = 0; i < 8; i++) { bytes.push(lenBits & 255); lenBits = Math.floor(lenBits / 256); }

      var a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
      var x = new Array(16);

      for (var off = 0; off < bytes.length; off += 64) {
        for (i = 0; i < 16; i++) {
          x[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
        }
        var oa = a, ob = b, oc = c, od = d;
        a = ff(a, b, c, d, x[0], 7, -680876936);   d = ff(d, a, b, c, x[1], 12, -389564586);
        c = ff(c, d, a, b, x[2], 17, 606105819);   b = ff(b, c, d, a, x[3], 22, -1044525330);
        a = ff(a, b, c, d, x[4], 7, -176418897);   d = ff(d, a, b, c, x[5], 12, 1200080426);
        c = ff(c, d, a, b, x[6], 17, -1473231341); b = ff(b, c, d, a, x[7], 22, -45705983);
        a = ff(a, b, c, d, x[8], 7, 1770035416);   d = ff(d, a, b, c, x[9], 12, -1958414417);
        c = ff(c, d, a, b, x[10], 17, -42063);     b = ff(b, c, d, a, x[11], 22, -1990404162);
        a = ff(a, b, c, d, x[12], 7, 1804603682);  d = ff(d, a, b, c, x[13], 12, -40341101);
        c = ff(c, d, a, b, x[14], 17, -1502002290); b = ff(b, c, d, a, x[15], 22, 1236535329);

        a = gg(a, b, c, d, x[1], 5, -165796510);   d = gg(d, a, b, c, x[6], 9, -1069501632);
        c = gg(c, d, a, b, x[11], 14, 643717713);  b = gg(b, c, d, a, x[0], 20, -373897302);
        a = gg(a, b, c, d, x[5], 5, -701558691);   d = gg(d, a, b, c, x[10], 9, 38016083);
        c = gg(c, d, a, b, x[15], 14, -660478335); b = gg(b, c, d, a, x[4], 20, -405537848);
        a = gg(a, b, c, d, x[9], 5, 568446438);    d = gg(d, a, b, c, x[14], 9, -1019803690);
        c = gg(c, d, a, b, x[3], 14, -187363961);  b = gg(b, c, d, a, x[8], 20, 1163531501);
        a = gg(a, b, c, d, x[13], 5, -1444681467); d = gg(d, a, b, c, x[2], 9, -51403784);
        c = gg(c, d, a, b, x[7], 14, 1735328473);  b = gg(b, c, d, a, x[12], 20, -1926607734);

        a = hh(a, b, c, d, x[5], 4, -378558);      d = hh(d, a, b, c, x[8], 11, -2022574463);
        c = hh(c, d, a, b, x[11], 16, 1839030562); b = hh(b, c, d, a, x[14], 23, -35309556);
        a = hh(a, b, c, d, x[1], 4, -1530992060);  d = hh(d, a, b, c, x[4], 11, 1272893353);
        c = hh(c, d, a, b, x[7], 16, -155497632);  b = hh(b, c, d, a, x[10], 23, -1094730640);
        a = hh(a, b, c, d, x[13], 4, 681279174);   d = hh(d, a, b, c, x[0], 11, -358537222);
        c = hh(c, d, a, b, x[3], 16, -722521979);  b = hh(b, c, d, a, x[6], 23, 76029189);
        a = hh(a, b, c, d, x[9], 4, -640364487);   d = hh(d, a, b, c, x[12], 11, -421815835);
        c = hh(c, d, a, b, x[15], 16, 530742520);  b = hh(b, c, d, a, x[2], 23, -995338652);

        a = ii(a, b, c, d, x[0], 6, -198630844);   d = ii(d, a, b, c, x[7], 10, 1126891415);
        c = ii(c, d, a, b, x[14], 15, -1416354905); b = ii(b, c, d, a, x[5], 21, -57434055);
        a = ii(a, b, c, d, x[12], 6, 1700485571);  d = ii(d, a, b, c, x[3], 10, -1894986606);
        c = ii(c, d, a, b, x[10], 15, -1051523);   b = ii(b, c, d, a, x[1], 21, -2054922799);
        a = ii(a, b, c, d, x[8], 6, 1873313359);   d = ii(d, a, b, c, x[15], 10, -30611744);
        c = ii(c, d, a, b, x[6], 15, -1560198380); b = ii(b, c, d, a, x[13], 21, 1309151649);
        a = ii(a, b, c, d, x[4], 6, -145523070);   d = ii(d, a, b, c, x[11], 10, -1120210379);
        c = ii(c, d, a, b, x[2], 15, 718787259);   b = ii(b, c, d, a, x[9], 21, -343485551);

        a = add32(a, oa); b = add32(b, ob); c = add32(c, oc); d = add32(d, od);
      }
      return toHex(a) + toHex(b) + toHex(c) + toHex(d);
    };
  })();

  // ---------- 工具 ----------
  function esc(s) { return String(s == null ? '' : s); }
  function avatarFor(nick, mail) {
    var seed = mail ? mail.trim().toLowerCase() : (nick || 'guest').trim().toLowerCase();
    return 'https://cravatar.cn/avatar/' + md5(seed) + '?d=mp&s=80';
  }
  function relTime(date) {
    var diff = Date.now() - date.getTime();
    var m = Math.floor(diff / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    var d = Math.floor(h / 24);
    if (d < 30) return d + ' 天前';
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }

  // ---------- DOM ----------
  var box, listEl, form, nickInput, mailInput, taInput, submitBtn, moreBtn, tipEl, countEl, loadingEl;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function mount() {
    var article = document.querySelector('article.post-content');
    if (!article || document.getElementById('blog-comments-box')) return false;
    if (article.querySelector('.fluid-comment-host')) return false;

    box = el('div'); box.id = 'blog-comments-box';
    var title = el('h3', 'bc-title'); countEl = el('span', 'bc-count');
    title.appendChild(document.createTextNode('评论 '));
    countEl.textContent = '(加载中)';
    title.appendChild(countEl);

    tipEl = el('div', 'bc-tip'); tipEl.style.display = 'none';

    // 表单
    form = el('div', 'bc-form');
    var row1 = el('div', 'bc-row');
    nickInput = el('input', 'bc-input'); nickInput.type = 'text';
    nickInput.placeholder = '昵称（必填）'; nickInput.maxLength = 24;
    mailInput = el('input', 'bc-input'); mailInput.type = 'email';
    mailInput.placeholder = '邮箱（选填，仅用于生成头像）'; mailInput.maxLength = 64;
    row1.appendChild(nickInput); row1.appendChild(mailInput);

    taInput = el('textarea', 'bc-ta');
    taInput.placeholder = '说点什么吧…（支持换行）';
    taInput.maxLength = CONFIG.maxLen;
    taInput.rows = 4;

    var row2 = el('div', 'bc-row bc-actions');
    var counter = el('span', 'bc-len'); counter.textContent = '0 / ' + CONFIG.maxLen;
    taInput.addEventListener('input', function () {
      counter.textContent = taInput.value.length + ' / ' + CONFIG.maxLen;
    });
    submitBtn = el('button', 'bc-submit'); submitBtn.type = 'button'; submitBtn.textContent = '发表评论';
    row2.appendChild(counter); row2.appendChild(submitBtn);

    form.appendChild(row1); form.appendChild(taInput); form.appendChild(row2);

    // 列表
    loadingEl = el('div', 'bc-loading'); loadingEl.textContent = '正在加载评论…';
    listEl = el('div', 'bc-list');
    moreBtn = el('button', 'bc-more'); moreBtn.type = 'button'; moreBtn.textContent = '加载更多';
    moreBtn.style.display = 'none';

    box.appendChild(title);
    box.appendChild(tipEl);
    box.appendChild(form);
    box.appendChild(loadingEl);
    box.appendChild(listEl);
    box.appendChild(moreBtn);

    article.appendChild(box);

    var style = document.createElement('style');
    style.textContent = CSS_TEXT;
    document.head.appendChild(style);

    submitBtn.addEventListener('click', onSubmit);
    moreBtn.addEventListener('click', function () { loadPage(false); });
    return true;
  }

  function showTip(text, ok) {
    tipEl.textContent = text;
    tipEl.className = 'bc-tip ' + (ok ? 'bc-ok' : 'bc-err');
    tipEl.style.display = 'block';
    clearTimeout(showTip._t);
    showTip._t = setTimeout(function () { tipEl.style.display = 'none'; }, 3500);
  }

  // ---------- LeanCloud ----------
  function loadScript(urls, cb) {
    (function tryNext(i) {
      if (i >= urls.length) return cb(new Error('SDK 加载失败（CDN 均不可达）'));
      var s = document.createElement('script');
      s.src = urls[i]; s.async = false;
      s.onload = function () { cb(null); };
      s.onerror = function () { s.remove(); tryNext(i + 1); };
      document.head.appendChild(s);
    })(0);
  }

  var AV = null, CommentCls = null;
  var pageCount = 0, total = 0;

  function initCloud(done) {
    loadScript(CDN_LIST, function (err) {
      if (err) { renderFatal('评论 SDK 加载失败，请检查网络后刷新重试'); return; }
      try {
        AV = window.AV;
        AV.init({ appId: CONFIG.lc.appId, appKey: CONFIG.lc.appKey, serverURL: CONFIG.lc.serverURL });
        CommentCls = AV.Object.extend('Comment');
        done();
      } catch (e) {
        renderFatal('评论系统初始化失败：' + esc(e.message));
      }
    });
  }

  function renderItem(o) {
    var item = el('div', 'bc-item');
    var img = el('img', 'bc-avatar'); img.src = avatarFor(o.nick, o.mail);
    img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    var body = el('div', 'bc-body');
    var head = el('div', 'bc-head');
    head.appendChild(el('span', 'bc-nick', o.nick || '匿名'));
    head.appendChild(el('span', 'bc-time', relTime(o.createdAt)));
    var content = el('div', 'bc-content', o.content);
    content.style.whiteSpace = 'pre-wrap';
    body.appendChild(head); body.appendChild(content);
    item.appendChild(img); item.appendChild(body);
    return item;
  }

  function loadPage(append) {
    var q = new AV.Query('Comment');
    q.equalTo('path', location.pathname);
    q.descending('createdAt');
    q.limit(CONFIG.pageSize);
    q.skip(append ? pageCount * CONFIG.pageSize : 0);
    loadingEl.textContent = '正在加载评论…';
    loadingEl.style.display = 'block';
    q.count().then(function (n) {
      total = n;
      countEl.textContent = '(' + n + ')';
      return q.find();
    }).then(function (objs) {
      if (!append) listEl.innerHTML = '';
      if (objs.length === 0 && pageCount === 0) {
        listEl.appendChild(el('div', 'bc-empty', '还没有评论，来抢沙发吧～'));
      }
      objs.forEach(function (obj) {
        listEl.appendChild(renderItem({
          nick: obj.get('nick'),
          mail: obj.get('mail'),
          content: obj.get('content'),
          createdAt: obj.createdAt
        }));
      });
      pageCount++;
      moreBtn.style.display = (pageCount * CONFIG.pageSize < total) ? 'block' : 'none';
      loadingEl.style.display = 'none';
    }).catch(function (e) {
      loadingEl.style.display = 'none';
      if (!append && e && /383|类权限|permission/i.test((e.message || '') + e.code)) {
        renderFatal('评论数据读取受限：请在 LeanCloud 控制台将 Comment 类权限设为「所有用户可读」');
      } else {
        renderFatal('评论加载失败：' + esc(e.message || e));
      }
    });
  }

  function renderFatal(text) {
    loadingEl.style.display = 'none';
    var f = el('div', 'bc-fatal', text);
    listEl.appendChild(f);
  }

  // ---------- 提交 ----------
  function onSubmit() {
    var nick = nickInput.value.trim();
    var mail = mailInput.value.trim();
    var content = taInput.value.trim();
    if (!nick) return showTip('请先填写昵称', false);
    if (!content) return showTip('评论内容不能为空', false);
    if (content.length > CONFIG.maxLen) return showTip('评论最长 ' + CONFIG.maxLen + ' 字', false);
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return showTip('邮箱格式不正确', false);

    var last = Number(localStorage.getItem('blogc_last') || 0);
    var wait = CONFIG.cooldownMs - (Date.now() - last);
    if (wait > 0) return showTip('发布太频繁啦，再等 ' + Math.ceil(wait / 1000) + ' 秒', false);

    submitBtn.disabled = true;
    submitBtn.textContent = '提交中…';

    var post = new CommentCls();
    post.set('path', location.pathname);
    post.set('page', document.title);
    post.set('nick', nick);
    post.set('mail', mail || '');
    post.set('content', content);

    post.save().then(function () {
      localStorage.setItem('blogc_last', String(Date.now()));
      taInput.value = '';
      submitBtn.disabled = false;
      submitBtn.textContent = '发表评论';
      showTip('评论发表成功！', true);
      // 刷新列表（本地先插入，同时后台同步计数）
      pageCount = 0;
      loadPage(false);
      notifyQmsg(nick, content);
    }).catch(function (e) {
      submitBtn.disabled = false;
      submitBtn.textContent = '发表评论';
      var msg = e && e.message ? e.message : String(e);
      if (/403|permission|权限/i.test(msg)) {
        showTip('提交被拒：请检查 LeanCloud 的 Comment 类权限是否已开放写', false);
      } else if (/404|not exist|不存在/i.test(msg)) {
        showTip('数据表 Comment 不存在，请在 LeanCloud 控制台创建', false);
      } else {
        showTip('提交失败：' + msg, false);
      }
    });
  }

  function notifyQmsg(nick, content) {
    if (!CONFIG.qmsg.enabled) return;
    var title = (document.querySelector('#seo-header') || {}).textContent || document.title;
    var brief = content.length > 80 ? content.slice(0, 80) + '…' : content;
    var link = 'https://tender0223.github.io' + location.pathname;
    var text = CONFIG.qmsg.blogName + ' 收到新评论\n文章：' + title +
      '\n昵称：' + nick + '\n内容：' + brief + '\n查看：' + link;
    // application/x-www-form-urlencoded 的 POST 是 CORS 简单请求：请求会送达（消息发出），
    // 但浏览器可能因缺少跨域响应头而报错，这里吞掉即可。
    fetch(CONFIG.qmsg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'msg=' + encodeURIComponent(text)
    }).catch(function () { });
  }

  // ---------- 样式 ----------
  var CSS_TEXT = [
    '#blog-comments-box{margin:24px 8px 0;padding-top:8px;font-size:15px;color:var(--fluid-board-color,#333)}',
    '#blog-comments-box .bc-title{font-weight:600;font-size:18px;margin:12px 0 12px}',
    '#blog-comments-box .bc-count{font-size:13px;color:#888;font-weight:400;margin-left:2px}',
    '#blog-comments-box .bc-tip{padding:8px 12px;border-radius:6px;font-size:13px;margin-bottom:10px}',
    '#blog-comments-box .bc-ok{background:#e8f7ee;color:#1a7f4b;border:1px solid #bfe8cf}',
    '#blog-comments-box .bc-err{background:#fdeeee;color:#b3392f;border:1px solid #f2c8c5}',
    '#blog-comments-box .bc-input{flex:1;min-width:0;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:14px;background:transparent;color:inherit;outline:none}',
    '#blog-comments-box .bc-input:focus{border-color:#4c8bf5}',
    '#blog-comments-box .bc-row{display:flex;gap:8px;margin-bottom:8px}',
    '#blog-comments-box .bc-ta{width:100%;box-sizing:border-box;padding:10px;border:1px solid #ddd;border-radius:6px;font-size:14px;font-family:inherit;resize:vertical;background:transparent;color:inherit;outline:none}',
    '#blog-comments-box .bc-ta:focus{border-color:#4c8bf5}',
    '#blog-comments-box .bc-actions{justify-content:space-between;align-items:center}',
    '#blog-comments-box .bc-len{font-size:12px;color:#999}',
    '#blog-comments-box .bc-submit{background:#4c8bf5;color:#fff;border:none;border-radius:6px;padding:8px 18px;font-size:14px;cursor:pointer}',
    '#blog-comments-box .bc-submit:disabled{opacity:.6;cursor:not-allowed}',
    '#blog-comments-box .bc-loading,#blog-comments-box .bc-empty,#blog-comments-box .bc-fatal{color:#999;font-size:13px;padding:14px 0}',
    '#blog-comments-box .bc-fatal{color:#b3392f}',
    '#blog-comments-box .bc-item{display:flex;gap:10px;padding:12px 0;border-top:1px solid rgba(128,128,128,.18)}',
    '#blog-comments-box .bc-avatar{width:40px;height:40px;border-radius:50%;flex-shrink:0;background:#eee}',
    '#blog-comments-box .bc-body{flex:1;min-width:0}',
    '#blog-comments-box .bc-head{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}',
    '#blog-comments-box .bc-nick{font-weight:600;font-size:14px}',
    '#blog-comments-box .bc-time{font-size:12px;color:#999}',
    '#blog-comments-box .bc-content{font-size:14px;line-height:1.7;margin-top:4px;word-break:break-word}',
    '#blog-comments-box .bc-more{display:block;width:100%;background:transparent;border:1px dashed #bbb;border-radius:6px;color:#666;padding:8px;font-size:13px;cursor:pointer;margin-top:10px}',
    // 深色模式（Fluid body.dark-mode / 系统偏好）
    'body.dark-mode #blog-comments-box .bc-input,body.dark-mode #blog-comments-box .bc-ta{border-color:#3a3f4b;color:#ddd}',
    'body.dark-mode #blog-comments-box .bc-input:focus,body.dark-mode #blog-comments-box .bc-ta:focus{border-color:#5f8ff7}',
    'body.dark-mode #blog-comments-box .bc-ok{background:#17362a;color:#7fd7a8;border-color:#2b5b44}',
    'body.dark-mode #blog-comments-box .bc-err{background:#3a2020;color:#e79a93;border-color:#5b3230}',
    'body.dark-mode #blog-comments-box .bc-time,body.dark-mode #blog-comments-box .bc-len,body.dark-mode #blog-comments-box .bc-loading,body.dark-mode #blog-comments-box .bc-empty{color:#888}',
    'body.dark-mode #blog-comments-box .bc-avatar{background:#2a2f3a}',
    'body.dark-mode #blog-comments-box .bc-more{border-color:#3a3f4b;color:#aaa}',
    '@media (prefers-color-scheme: dark){html:not([data-user-color-scheme=light]) #blog-comments-box .bc-input,html:not([data-user-color-scheme=light]) #blog-comments-box .bc-ta{border-color:#3a3f4b;color:#ddd}}'
  ].join('\n');

  // ---------- 启动 ----------
  function boot() {
    if (!mount()) return;
    if (!isConfigured()) {
      loadingEl.textContent = '';
      renderFatal('评论系统正在配置中，敬请期待');
      return;
    }
    initCloud(function () {
      loadPage(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

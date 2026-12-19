/* FAWAZ inside Chiaki: grab key frames -> decode (WebCodecs) -> OCR -> translate -> overlay */
(function () {
  'use strict';
  var DBG = true; // text is filled always; the box itself is shown/hidden by settings
  try {
    if (localStorage.getItem('fz_br_set') !== '1') { localStorage.setItem('streamBitrateLocal', '5000'); localStorage.setItem('fz_br_set', '1'); }
    if (localStorage.getItem('fz_res_set') !== '2') { localStorage.setItem('streamResolution', '3'); localStorage.setItem('streamFps', '30'); localStorage.setItem('fz_res_set', '2'); }
    if (localStorage.getItem('fz_codec_set') !== '2') {
      ['streamCodec', 'streamCodecLocalPS5', 'streamCodecRemotePS5'].forEach(function (k) { localStorage.setItem(k, 'h264'); });
      localStorage.setItem('streamHdr', '0');
      localStorage.setItem('fz_codec_set', '2');
    }
  } catch (e) {}
  var dbg = document.createElement('div');
  dbg.style.cssText = 'position:fixed;left:24px;top:24px;z-index:99999;background:rgba(20,0,40,.85);color:#fff;' +
    'font:17px/1.3 sans-serif;padding:10px 14px;border-radius:12px;border:2px solid #ff4fa3;max-width:1300px;' +
    'white-space:pre-wrap;direction:ltr;pointer-events:none';
  var thumb = document.createElement('canvas'); thumb.width = 480; thumb.height = 122;
  thumb.style.cssText = 'display:block;margin-top:6px;border:1px solid #fff4;width:480px;height:122px';
  var dbgText = document.createElement('div');
  dbg.appendChild(dbgText); dbg.appendChild(thumb);
  document.body.appendChild(dbg);

  // ---------- subtitle look & settings (same looks as the old FAWAZ GTA6 TV app) ----------
  var CFG = { hport: 0, rt: 70, rb: 97, rl: 10, rr: 90, style: 0, pm: 0, size: 46, bottom: 70, bgw: 900, pad: 16, hold: 2, speed: 0, dbg: 0, cv: 0 };
  try { var sv0 = JSON.parse(localStorage.getItem('fz_cfg') || '{}'); for (var k0 in sv0) if (k0 in CFG) CFG[k0] = sv0[k0]; } catch (e) {}
  if (CFG.cv !== 4) { CFG.speed = 0; CFG.rt = 70; CFG.rb = 97; CFG.rl = 10; CFG.rr = 90; CFG.cv = 4; } // read only the bottom strip: lighter + smoother
  CFG.pm = 0; // translation always above the English text
  function saveCfg() { try { localStorage.setItem('fz_cfg', JSON.stringify(CFG)); } catch (e) {} }
  var STYLE_NAMES = ['Glass غامق', 'Glass فاتح', 'عادي (أسود)', 'بلا خلفية', 'أسود شفاف', 'زهر GTA', 'نيون', 'أبيض', 'شريط عريض', 'غروب Vice City'];
  var PM_NAMES = ['فوق النص الإنكليزي', 'تحت النص الإنكليزي', 'مكان النص (يغطّيه)', 'ثابت تحت الشاشة'];
  var HOLD_VALS = [0, 1, 2, 3, 5];
  var SPEED_VALS = [300, 600, 1000], SPEED_NAMES = ['سريع', 'عادي', 'خفيف'];
  var fzcss = document.createElement('style');
  fzcss.textContent =
    '#fzsub{position:fixed;left:160px;right:160px;bottom:70px;text-align:center;z-index:99998;display:none;pointer-events:none}' +
    '.fzside{position:fixed;z-index:99998;display:none;pointer-events:none;transform:translateX(-50%);text-align:center;width:max-content;max-width:640px}' +
    '.fzside span{min-width:0!important;padding-left:24px!important;padding-right:24px!important}' +
    '.fzb span{display:inline-block;color:#fff;font:46px/1.5 Tahoma,Arial,sans-serif;padding:16px 48px;min-width:900px;box-sizing:border-box;border-radius:28px;direction:rtl;text-shadow:0 2px 8px rgba(0,0,0,.65);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}' +
    '.fzb.s0 span{background:linear-gradient(135deg,rgba(55,55,80,.80),rgba(12,12,22,.88));border:2px solid rgba(255,255,255,.28);box-shadow:0 12px 44px rgba(0,0,0,.45),inset 0 2px 0 rgba(255,255,255,.30)}' +
    '.fzb.s1 span{background:linear-gradient(135deg,rgba(255,255,255,.30),rgba(255,255,255,.10));border:2px solid rgba(255,255,255,.50);box-shadow:0 12px 44px rgba(0,0,0,.35),inset 0 2px 0 rgba(255,255,255,.60)}' +
    '.fzb.s2 span{background:rgba(0,0,0,.94);border-radius:12px}' +
    '.fzb.s3 span{background:none;border:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;text-shadow:0 0 6px #000,3px 3px 3px #000,-3px -3px 3px #000,3px -3px 3px #000,-3px 3px 3px #000;font-weight:bold}' +
    '.fzb.s4 span{background:rgba(0,0,0,.55);border-radius:14px}' +
    '.fzb.s5 span{background:linear-gradient(135deg,rgba(255,79,163,.88),rgba(124,58,237,.88));border:2px solid rgba(255,255,255,.35);box-shadow:0 12px 40px rgba(124,58,237,.45)}' +
    '.fzb.s6 span{background:rgba(8,6,20,.85);border:3px solid #ff4fa3;box-shadow:0 0 18px #ff4fa3,0 0 42px rgba(255,79,163,.55),inset 0 0 14px rgba(255,79,163,.35);text-shadow:0 0 10px rgba(255,140,200,.9)}' +
    '.fzb.s7 span{background:rgba(255,255,255,.95);color:#111;text-shadow:none;box-shadow:0 10px 30px rgba(0,0,0,.35)}' +
    '#fzsub.s8{left:0;right:0}.fzb.s8 span{display:block;min-width:0;border-radius:0;background:rgba(0,0,0,.88);padding:18px 120px}' +
    '.fzb.s9 span{background:linear-gradient(90deg,rgba(255,138,0,.9),rgba(255,79,163,.9) 55%,rgba(155,81,224,.9));border:2px solid rgba(255,255,255,.4);box-shadow:0 12px 40px rgba(255,79,163,.4)}' +
    '#fzset{position:fixed;right:60px;top:60px;z-index:100000;background:rgba(14,8,32,.94);color:#fff;border:3px solid #ff4fa3;border-radius:22px;padding:22px 30px;font:28px/1.6 Tahoma,sans-serif;direction:rtl;min-width:640px;display:none;box-shadow:0 0 40px rgba(255,79,163,.45)}' +
    '#fzset .t{color:#ff6fb5;font-weight:bold;font-size:34px;margin-bottom:8px}#fzset .r{padding:4px 14px;border-radius:12px}#fzset .r.on{background:linear-gradient(90deg,#ff8a00,#ff4fa3)}' +
    '#fzset .v{float:left;direction:rtl}#fzset small{display:block;opacity:.7;font-size:20px;margin-top:10px}';
  document.head.appendChild(fzcss);
  var sub = document.createElement('div'); sub.id = 'fzsub';
  function mkSide() { var e = document.createElement('div'); e.className = 'fzb fzside'; var sp = document.createElement('span'); e.appendChild(sp); document.body.appendChild(e); return { el: e, sp: sp }; }
  var subtext = document.createElement('span'); sub.appendChild(subtext);
  document.body.appendChild(sub);
  function applyLook() {
    sub.className = 'fzb s' + CFG.style;
    [sideL, sideR].forEach(function (z) { z.el.className = 'fzb fzside s' + CFG.style; z.sp.style.fontSize = Math.round(CFG.size * 0.8) + 'px'; z.sp.style.paddingTop = z.sp.style.paddingBottom = Math.round(CFG.pad * 0.7) + 'px'; });
    subtext.style.fontSize = CFG.size + 'px';
    subtext.style.minWidth = CFG.style === 8 ? '' : CFG.bgw + 'px';
    subtext.style.paddingTop = subtext.style.paddingBottom = CFG.pad + 'px';
    dbg.style.display = CFG.dbg ? 'block' : 'none';
  }
  var sideL = mkSide(), sideR = mkSide();
  function setSubText(t) { subtext.style.whiteSpace = 'pre-line'; subtext.textContent = t; }
  // position: topF / botF = text top / bottom as fraction of the picture (null = fixed)
  function placeSub(topF, botF) {
    var H = window.innerHeight || 1080;
    sub.style.top = ''; subtext.style.minHeight = '';
    if (CFG.pm === 3 || topF == null) { sub.style.bottom = CFG.bottom + 'px'; return; }
    var yT = topF * H, yB = (botF == null ? topF + 0.05 : botF) * H;
    if (CFG.pm === 0) sub.style.bottom = Math.max(10, Math.round(H - yT + 14)) + 'px';
    else if (CFG.pm === 1) { sub.style.bottom = 'auto'; sub.style.top = Math.round(yB + 14) + 'px'; }
    else { sub.style.bottom = Math.max(0, Math.round(H - yB - 16)) + 'px'; subtext.style.minHeight = Math.max(0, Math.round(yB - yT)) + 'px'; }
  }

  // ---------- settings panel: GREEN key opens it, arrows change, OK/Back closes ----------
  var setp = document.createElement('div'); setp.id = 'fzset'; document.body.appendChild(setp);
  var ITEMS = [
    { n: 'الصورة', g: function () { return hdmiMode ? 'HDMI (دقة كاملة)' : 'ريموت بلاي'; }, c: function () { toggleHdmi(); } },
    { n: 'مدخل HDMI تبع الـ PS5', g: function () { return CFG.hport ? 'HDMI ' + CFG.hport : 'تلقائي'; }, c: function (d) { CFG.hport = (CFG.hport + d + 5) % 5; if (hdmiOn) { saveCfg(); hdmiShowNow(); } } },
    { n: 'دقة القراءة (بعد ما تعيد الاتصال)', g: function () { var r = '3'; try { r = localStorage.getItem('streamResolution') || '3'; } catch (e) {} return r === '4' ? '1080p' : '720p'; }, c: function () { try { localStorage.setItem('streamResolution', localStorage.getItem('streamResolution') === '4' ? '3' : '4'); } catch (e) {} } },
    { n: '📐 منطقة القراءة: من فوق', g: function () { return CFG.rt + '%'; }, c: function (d) { CFG.rt = Math.max(0, Math.min(CFG.rb - 10, CFG.rt + d * 5)); } },
    { n: '📐 منطقة القراءة: لتحت', g: function () { return CFG.rb + '%'; }, c: function (d) { CFG.rb = Math.max(CFG.rt + 10, Math.min(100, CFG.rb + d * 5)); } },
    { n: '📐 منطقة القراءة: من الشمال', g: function () { return CFG.rl + '%'; }, c: function (d) { CFG.rl = Math.max(0, Math.min(CFG.rr - 10, CFG.rl + d * 5)); } },
    { n: '📐 منطقة القراءة: لليمين', g: function () { return CFG.rr + '%'; }, c: function (d) { CFG.rr = Math.max(CFG.rl + 10, Math.min(100, CFG.rr + d * 5)); } },
    { n: 'الشكل', g: function () { return (CFG.style + 1) + '. ' + STYLE_NAMES[CFG.style]; }, c: function (d) { CFG.style = (CFG.style + d + 10) % 10; } },
    { n: 'حجم الخط', g: function () { return CFG.size; }, c: function (d) { CFG.size = Math.max(28, Math.min(80, CFG.size + d * 4)); } },
    { n: 'المكان من تحت (ثابت)', g: function () { return CFG.bottom; }, c: function (d) { CFG.bottom = Math.max(0, Math.min(900, CFG.bottom + d * 20)); } },
    { n: 'عرض الخلفية', g: function () { return CFG.bgw; }, c: function (d) { CFG.bgw = Math.max(0, Math.min(1800, CFG.bgw + d * 100)); } },
    { n: 'سماكة الخلفية', g: function () { return CFG.pad; }, c: function (d) { CFG.pad = Math.max(0, Math.min(60, CFG.pad + d * 4)); } },
    { n: 'قدّيش تضل الترجمة', g: function () { return CFG.hold + ' ث'; }, c: function (d) { var i = HOLD_VALS.indexOf(CFG.hold); i = Math.max(0, Math.min(HOLD_VALS.length - 1, (i < 0 ? 2 : i) + d)); CFG.hold = HOLD_VALS[i]; } },
    { n: 'السرعة', g: function () { return SPEED_NAMES[CFG.speed]; }, c: function (d) { CFG.speed = Math.max(0, Math.min(2, CFG.speed + d)); } },
    { n: 'المربع الزهري', g: function () { return CFG.dbg ? 'ظاهر' : 'مخفي'; }, c: function () { CFG.dbg = CFG.dbg ? 0 : 1; } }
  ];
  var selI = 0, setOpen = false;
  var areaBox = document.createElement('div');
  areaBox.style.cssText = 'position:fixed;z-index:99997;border:4px dashed #ff4fa3;background:rgba(255,79,163,.10);display:none;pointer-events:none;box-sizing:border-box';
  document.body.appendChild(areaBox);
  function drawArea() {
    areaBox.style.left = CFG.rl + '%'; areaBox.style.top = CFG.rt + '%';
    areaBox.style.width = (CFG.rr - CFG.rl) + '%'; areaBox.style.height = (CFG.rb - CFG.rt) + '%';
    areaBox.style.display = 'block';
  }
  function drawSet() {
    var h = '<div class="t">⚙️ إعدادات الترجمة</div>';
    ITEMS.forEach(function (it, i) { h += '<div class="r' + (i === selI ? ' on' : '') + '">' + it.n + '<span class="v">' + it.g() + '</span></div>'; });
    h += '<small>⬆️⬇️ اختار · ⬅️➡️ غيّر · OK أو ⏯ أو رجوع للتسكير</small>';
    setp.innerHTML = h;
  }
  function preview() { setSubText('هيك بتطلع الترجمة عالشاشة'); sub.style.display = 'block'; placeSub(CFG.pm === 1 ? 0.78 : 0.86, 0.92); drawArea(); }
  function openSet(o) { setOpen = o; setp.style.display = o ? 'block' : 'none'; if (o) { drawSet(); preview(); } else { sub.style.display = 'none'; areaBox.style.display = 'none'; saveCfg(); } }

  var st = { grabs: 0, frames: 0, decErr: '', ocrMs: 0, en: '', ar: '', note: '', lastText: 0 };
  function show() {
    if (!DBG) return;
    dbgText.textContent = 'hook: ' + (typeof hk !== 'undefined' ? hk.installed + ' calls=' + hk.calls + ' keys=' + hk.keys + '\n' + hk.info + '\napi: ' + hk.api  : '') + '\n' + 'FAWAZ v0.6.1 runs=' + ocrRuns + ' ocr:' + (workerReady ? 'ready' : 'loading') + (st.ocrErr ? '(' + st.ocrErr + ')' : '') + '  keys=' + st.grabs + ' frames=' + st.frames + ' rec=' + st.recov + ' codec=' + curCodec + ' hw=' + st.hw + ' hevcOK=' + st.hevcOk + ' q=' + (decoder ? decoder.decodeQueueSize : '-') + ' drop=' + qDrop + ' ocr=' + st.ocrMs + 'ms\n' +
      (st.decErr ? 'decoder: ' + st.decErr + '\n' : '') + (st.hdmi ? st.hdmi + '\n' : '') + (st.note ? st.note + '\n' : '') +
      'EN: ' + st.en + '\nAR: ' + st.ar;
  }
  show();


  // ---------- 0. HDMI mode: show the PS5 straight from HDMI, Chiaki only reads ----------
  var hdmiMode = true;
  try { var sv = localStorage.getItem('fz_hdmi2'); if (sv !== null) hdmiMode = sv === '1'; } catch (e) {}
  var css = document.createElement('style');
  css.textContent = 'body.fz-hdmi,body.fz-hdmi #screen-stream,body.fz-hdmi .screen{background:transparent!important}' +
    'body.fz-hdmi #stream-video{opacity:0!important}html{background:transparent!important}';
  document.head.appendChild(css);
  var hdmiOn = false;
  function tvwShow(cb) {
    tizen.tvwindow.show(function () { cb && cb(); }, function (e) { st.hdmi = 'tvwindow: ' + e.message; show(); },
      ['0px', '0px', '1920px', '1080px'], 'MAIN', 'BEHIND');
  }
  function hdmiStart() {
    if (hdmiOn || !window.tizen || !tizen.tvwindow) return;
    hdmiOn = true;
    document.body.classList.add('fz-hdmi');
    try { fzbc.postMessage('hdmi1'); } catch (e) {}
    setTimeout(function () { if (hdmiOn) hdmiShowNow(); }, 1500);
  }
  function hdmiShowNow() {
    try {
      tvwShow(function () {
        var cur = null; try { cur = tizen.tvwindow.getSource(); } catch (e) {}
        tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (vs) {
          var list = (vs && vs.connected) || [], names = list.map(function (x) { return x.type + (x.number || ''); }).join(',');
          st.hdmi = 'HDMI now=' + (cur ? cur.type + (cur.number || '') : '?') + ' connected=[' + names + '] want=' + (CFG.hport || 'auto'); show();
          var pick = null;
          for (var i = 0; i < list.length; i++) if (list[i].type === 'HDMI' && (!CFG.hport || list[i].number === CFG.hport)) { pick = list[i]; break; }
          if (!pick) { st.hdmi += ' -> no match'; show(); return; }
          if (cur && cur.type === 'HDMI' && cur.number === pick.number) return;
          tizen.tvwindow.setSource(pick, function () { tvwShow(); st.hdmi += ' -> set HDMI' + pick.number; show(); }, function (e) { st.hdmi += ' setSource: ' + e.message; show(); });
        }, function (e) { st.hdmi = 'VIDEOSOURCE error ' + (e && e.message); show(); });
      });
    } catch (e) { st.hdmi = 'HDMI error ' + e.message; show(); }
  }
  function hdmiStop() {
    if (!hdmiOn) return;
    hdmiOn = false;
    document.body.classList.remove('fz-hdmi');
    try { fzbc.postMessage('hdmi0'); } catch (e) {}
    try { tizen.tvwindow.hide(function () {}, function () {}, 'MAIN'); } catch (e) {}
  }
  applyLook();
  function toggleHdmi() {
    hdmiMode = !hdmiMode;
    try { localStorage.setItem('fz_hdmi2', hdmiMode ? '1' : '0'); } catch (x) {}
    if (!hdmiMode) hdmiStop();
    st.note = hdmiMode ? 'HDMI mode ON' : 'Stream mode'; show();
  }
  ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'ChannelUp', 'ChannelDown'].forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) {} });
  ['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'].forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) {} });
  document.addEventListener('keydown', function (e) {
    var kc = e.keyCode;
    if (kc === 404 || kc === 10252 || kc === 415 || kc === 19 || kc === 427 || kc === 428) { openSet(!setOpen); e.preventDefault(); e.stopImmediatePropagation(); return; } // GREEN: settings
    if (kc === 405) { CFG.dbg = CFG.dbg ? 0 : 1; saveCfg(); applyLook(); e.preventDefault(); e.stopImmediatePropagation(); return; } // YELLOW: pink box
    if (kc === 406) { CFG.style = (CFG.style + 1) % 10; saveCfg(); applyLook(); setSubText((CFG.style + 1) + '. ' + STYLE_NAMES[CFG.style]); sub.style.display = 'block'; placeSub(null); st.lastText = Date.now(); e.preventDefault(); e.stopImmediatePropagation(); return; } // BLUE: next look
    if (setOpen) {
      if (kc === 38) selI = (selI + ITEMS.length - 1) % ITEMS.length;
      else if (kc === 40) selI = (selI + 1) % ITEMS.length;
      else if (kc === 37 || kc === 39) { ITEMS[selI].c(kc === 39 ? 1 : -1); applyLook(); }
      else if (kc === 13 || kc === 10009 || kc === 8) { openSet(false); e.preventDefault(); e.stopImmediatePropagation(); return; }
      else return;
      saveCfg(); drawSet(); preview(); e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (kc === 403) toggleHdmi();
  }, true);


  // ---------- H. hook the TV media API (works with the original Chiaki core) ----------
  var hk = { installed: '', calls: 0, keys: 0, info: '', api: '' };
  function isIdr(u8) {
    var n = Math.min(u8.length - 4, 4096);
    for (var i = 0; i < n; i++) {
      if (u8[i] === 0 && u8[i + 1] === 0 && (u8[i + 2] === 1 || (u8[i + 2] === 0 && u8[i + 3] === 1))) {
        var o = u8[i + 2] === 1 ? i + 3 : i + 4; var t = u8[o] & 0x1f;
        if (t === 5) return true;
      }
    }
    return false;
  }
  function findBytes(a, depth) {
    if (!a || depth > 2) return null;
    if (a instanceof Uint8Array) return a;
    if (a instanceof ArrayBuffer) return new Uint8Array(a);
    if (ArrayBuffer.isView && ArrayBuffer.isView(a)) return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    if (typeof a === 'object') { for (var k in a) { try { var r = findBytes(a[k], depth + 1); if (r && r.length > 200) return r; } catch (e) {} } }
    return null;
  }
  function describe(args) {
    var out = [];
    for (var i = 0; i < args.length && i < 4; i++) {
      var a = args[i], d = typeof a;
      if (a && typeof a === 'object') {
        d = (a.constructor && a.constructor.name) || 'obj';
        if (a.byteLength != null) d += '[' + a.byteLength + ']';
        else { var ks = []; for (var k in a) { ks.push(k); if (ks.length > 8) break; } d += '{' + ks.join(',') + '}'; }
      } else if (d === 'number') d = 'n:' + a;
      out.push(d);
    }
    return out.join(' | ');
  }
  var lastHdr = null;
  function onPacket(args) {
    hk.calls++;
    if (hk.calls <= 3 || hk.calls % 600 === 0) hk.info = describe(args);
    var u8 = null; for (var i = 0; i < args.length && !u8; i++) u8 = findBytes(args[i], 0);
    if (!u8 || u8.length < 100) return;
    if (isIdr(u8)) {
      hk.keys++;
      if (window.FawazWantKey) { window.FawazWantKey = false; window.FawazFrame(u8.slice(0)); }
    }
  }
  function wrapProto(name, obj) {
    if (!obj || !obj.prototype) return;
    var p = obj.prototype, names = Object.getOwnPropertyNames(p);
    names.forEach(function (m) {
      if (!/append/i.test(m) || typeof p[m] !== 'function') return;
      var orig = p[m];
      p[m] = function () { try { onPacket(arguments); } catch (e) {} return orig.apply(this, arguments); };
      hk.installed += name + '.' + m + ' ';
    });
  }
  function installHook() {
    var roots = [];
    try { if (window.tizentvwasm) roots.push(['tizentvwasm', window.tizentvwasm]); } catch (e) {}
    roots.push(['window', window]);
    roots.forEach(function (r) {
      var o = r[1];
      ['ElementaryMediaTrack', 'ElementaryMediaStreamSource', 'ElementaryMediaPacket'].forEach(function (c) {
        try { if (o[c]) wrapProto(r[0] + '.' + c, o[c]); } catch (e) {}
      });
    });
    try { if (window.tizentvwasm) hk.api = Object.getOwnPropertyNames(window.tizentvwasm).slice(0, 12).join(','); } catch (e) {}
    if (!hk.installed) hk.installed = 'none';
  }
  installHook();
  setTimeout(function () { if (hk.installed === 'none') { hk.installed = ''; installHook(); show(); } }, 4000);


  // ---------- S. scan the page for the media glue (diagnostic) ----------
  hk.scan = '';
  function scanGlue() {
    var hits = [], srcHits = [];
    var names = Object.getOwnPropertyNames(window);
    for (var i = 0; i < names.length; i++) {
      var n = names[i], v;
      try { v = window[n]; } catch (e) { continue; }
      if (/emss|elementary|tizentv|wasmplayer|mediatrack/i.test(n)) hits.push(n + ':' + typeof v);
      if (typeof v === 'function' && n.charAt(0) === '_' && n.length < 60) {
        var src = '';
        try { src = Function.prototype.toString.call(v); } catch (e) {}
        if (/appendPacket|AppendPacket|append_packet/.test(src)) srcHits.push(n + ' => ' + src.replace(/\s+/g, ' ').slice(0, 160));
      }
    }
    var mk = [];
    try { for (var k in Module) if (/emss|elementary|track|append/i.test(k)) mk.push(k); } catch (e) {}
    hk.scan = 'globals: ' + hits.slice(0, 12).join(', ') + '\nModule: ' + mk.slice(0, 10).join(', ') +
      '\nfuncs(' + srcHits.length + '): ' + srcHits.slice(0, 3).join('\n  ');
    show();
  }


  // ---------- G. frames come from the glue hook (page or worker) via BroadcastChannel ----------
  var fzbc = null;
  try {
    fzbc = new BroadcastChannel('fawaz');
    fzbc.onmessage = function (e) {
      var d = e.data || {};
      if (d.stat) { hk.calls = d.stat.calls; hk.keys = d.stat.keys; hk.info = 'video=' + d.stat.vids + ' ' + d.stat.kinds; hk.installed = d.stat.hooked; show(); }
      if (d.pkt) onPkt(d.pkt, d.key, d.codec);
    };
    var fzv = new BroadcastChannel('fawazv'); fzv.onmessage = fzbc.onmessage;
    setInterval(function () { try { fzbc.postMessage(hdmiOn ? 'hdmi1' : 'hdmi0'); } catch (e) {} }, 5000);
  } catch (e) { hk.installed = 'no BroadcastChannel'; }

  // ---------- 1. decode the whole stream (WebCodecs), look at ~1 frame per second ----------
  var decTry = 0, decoder = null, ts = 0, busy = false, lastGrab = 0, curCodec = '', needKey = true, lastProc = 0, qDrop = 0;
  function codecStr(c) { return c === 'hevc' ? 'hev1.1.6.L153.B0' : 'avc1.640028'; }
  function makeDecoder() {
    if (typeof VideoDecoder === 'undefined') { st.decErr = 'no WebCodecs on this TV'; return null; }
    var d = new VideoDecoder({
      output: function (frame) {
        st.frames++;
        var now = Date.now(); lastOutAt = now;
        if (!busy && now - lastProc > SPEED_VALS[CFG.speed]) { lastProc = now; busy = true; try { onFrame(frame); } catch (e) { busy = false; st.note = 'frame ' + e.message; } }
        frame.close();
      },
      error: function (e) { st.decErr = curCodec + '/' + st.hw + ' ' + (e && e.name) + ': ' + String(e && e.message || e); decoder = null; needKey = true; try { fzbc.postMessage('idr'); } catch (x) {} show(); }
    });
    var hw = decTry < 3 ? 'prefer-software' : 'no-preference';
    try { d.configure({ codec: codecStr(curCodec), optimizeForLatency: true, hardwareAcceleration: hw }); st.hw = hw; }
    catch (e) { st.decErr = 'configure ' + curCodec + ' ' + hw + ': ' + e.message; decTry++; return null; }
    return d;
  }
  var psHdr = null; st.recov = 0;
  function extractPS(u, codec) {
    // collect SPS/PPS (h264 7/8, hevc 32/33/34) NALs from an Annex-B buffer
    var out = [], i = 0, n = u.length, starts = [];
    while (i + 3 < n) {
      if (u[i] === 0 && u[i + 1] === 0 && (u[i + 2] === 1 || (u[i + 2] === 0 && u[i + 3] === 1))) {
        var sc = u[i + 2] === 1 ? 3 : 4; starts.push([i, i + sc]); i += sc;
      } else i++;
    }
    for (var k = 0; k < starts.length; k++) {
      var b = starts[k][1], e = k + 1 < starts.length ? starts[k + 1][0] : n;
      var t = codec === 'hevc' ? (u[b] >> 1) & 0x3f : u[b] & 0x1f;
      var ps = codec === 'hevc' ? (t >= 32 && t <= 34) : (t === 7 || t === 8);
      if (ps) out.push(u.subarray(starts[k][0], e));
    }
    if (!out.length) return null;
    var len = 0; out.forEach(function (a) { len += a.length; });
    var r = new Uint8Array(len), o = 0; out.forEach(function (a) { r.set(a, o); o += a.length; });
    return r;
  }
  var lastAsk = 0;
  function askIdr() { var n = Date.now(); if (n - lastAsk < 2500) return; lastAsk = n; st.recov++; try { fzbc.postMessage('idr'); } catch (e) {} }
  var lastPktAt = 0, lastOutAt = 0, wdAt = 0, liveSince = 0, lrAt = 0, avcForce = false, pkN = 0, kyN = 0;
  // ---- AVC (length-prefixed) mode for H.264: lets us restart the decoder on ANY frame after an error ----
  var avcSps = null, avcPps = null, avcDesc = null, avcCodec = '';
  function nalsOf(u) {
    var starts = [], i = 0, n = u.length, out = [];
    while (i + 3 <= n) {
      if (u[i] === 0 && u[i + 1] === 0 && (u[i + 2] === 1 || (i + 3 < n && u[i + 2] === 0 && u[i + 3] === 1))) {
        var sc = u[i + 2] === 1 ? 3 : 4; starts.push([i, i + sc]); i += sc;
      } else i++;
    }
    for (var k = 0; k < starts.length; k++) out.push(u.subarray(starts[k][1], k + 1 < starts.length ? starts[k + 1][0] : n));
    return out;
  }
  function buildDesc() {
    var s = avcSps, p = avcPps, d = new Uint8Array(11 + s.length + p.length), o = 0;
    d[o++] = 1; d[o++] = s[1]; d[o++] = s[2]; d[o++] = s[3]; d[o++] = 0xff; d[o++] = 0xe1;
    d[o++] = s.length >> 8; d[o++] = s.length & 255; d.set(s, o); o += s.length;
    d[o++] = 1; d[o++] = p.length >> 8; d[o++] = p.length & 255; d.set(p, o);
    avcDesc = d;
    avcCodec = 'avc1.' + [s[1], s[2], s[3]].map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  }
  function makeAvcDecoder() {
    var d = new VideoDecoder({
      output: function (frame) {
        st.frames++;
        var now = Date.now(); lastOutAt = now;
        if (!busy && now - lastProc > SPEED_VALS[CFG.speed]) { lastProc = now; busy = true; try { onFrame(frame); } catch (e) { busy = false; st.note = 'frame ' + e.message; } }
        frame.close();
      },
      error: function (e) { st.decErr = 'avc ' + (e && e.name) + ': ' + String(e && e.message || e); st.recov++; decoder = null; show(); }
    });
    try { d.configure({ codec: avcCodec, description: avcDesc, optimizeForLatency: true, hardwareAcceleration: 'prefer-software' }); st.hw = 'avc-sw'; }
    catch (e) { try { d.configure({ codec: avcCodec, description: avcDesc, optimizeForLatency: true }); st.hw = 'avc'; } catch (e2) { st.decErr = 'avc configure: ' + e2.message; return null; } }
    return d;
  }
  var avcFresh = true, avcFirst = true;
  function onAvcPkt(bytes) {
    var nals = nalsOf(bytes), keep = [], len = 0, idr = false, changed = false;
    nals.forEach(function (nl) {
      if (!nl.length) return;
      var t = nl[0] & 31;
      if (t === 7) { if (!avcSps || avcSps.length !== nl.length || avcSps.some(function (x, i) { return x !== nl[i]; })) { avcSps = nl.slice(0); changed = true; } return; }
      if (t === 8) { if (!avcPps || avcPps.length !== nl.length) { avcPps = nl.slice(0); changed = true; } return; }
      if (t === 9 || t === 6) return;
      if (t === 5) idr = true;
      keep.push(nl); len += 4 + nl.length;
    });
    if (!avcSps || !avcPps) return;
    if (changed || !avcDesc) { buildDesc(); try { decoder && decoder.close(); } catch (e) {} decoder = null; }
    if (!keep.length) return;
    if (!decoder) {
      // the TV's decoder only restarts on a real key frame (IDR) -> ask the PS5 for one and wait
      if (!idr && !avcFirst && !avcForce) { askIdr(); return; }
      avcForce = false;
      decoder = makeAvcDecoder(); if (!decoder) return; avcFresh = true; avcFirst = false;
    }
    if (decoder.decodeQueueSize > 60) { qDrop++; try { decoder.close(); } catch (x) {} decoder = null; return; }
    var out = new Uint8Array(len), o = 0;
    keep.forEach(function (nl) { out[o++] = nl.length >>> 24; out[o++] = (nl.length >> 16) & 255; out[o++] = (nl.length >> 8) & 255; out[o++] = nl.length & 255; out.set(nl, o); o += nl.length; });
    try {
      ts += 16667;
      decoder.decode(new EncodedVideoChunk({ type: (avcFresh || idr) ? 'key' : 'delta', timestamp: ts, data: out }));
      if (avcFresh || idr) st.grabs++;
      avcFresh = false;
    } catch (e) { st.decErr = 'avc decode ' + e.message; st.recov++; try { decoder.close(); } catch (x) {} decoder = null; }
  }
  function onPkt(bytes, key, codec) {
    lastPktAt = Date.now(); pkN++; if (key) kyN++;
    if ((codec || curCodec) === 'h264' && typeof VideoDecoder !== 'undefined') { curCodec = 'h264'; return onAvcPkt(bytes); }
    if (codec && codec !== curCodec) { curCodec = codec; try { decoder && decoder.close(); } catch (e) {} decoder = null; needKey = true; psHdr = null; }
    if (key) { var p = extractPS(bytes, curCodec); if (p) psHdr = p; }
    var asKey = key;
    if (needKey && !key) { askIdr(); return; }
    if (!decoder) { decoder = makeDecoder(); if (!decoder) return; }
    if (decoder.decodeQueueSize > 120) { qDrop++; try { decoder.close(); } catch (x) {} decoder = null; needKey = true; return; }
    try {
      ts += 16667;
      decoder.decode(new EncodedVideoChunk({ type: asKey ? 'key' : 'delta', timestamp: ts, data: bytes }));
      if (asKey) { needKey = false; st.grabs++; }
    } catch (e) { st.decErr = 'decode ' + e.message; needKey = true; try { decoder.close(); } catch (x) {} decoder = null; }
  }
  window.FawazFrame = function (bytes, codec) { onPkt(bytes, true, codec); };
  if (typeof VideoDecoder !== 'undefined' && VideoDecoder.isConfigSupported) {
    VideoDecoder.isConfigSupported({ codec: 'hev1.1.6.L153.B0' }).then(function (r) { st.hevcOk = r.supported; show(); }).catch(function () {});
  }

  // ---------- 2. bottom strip -> binarize ----------
  var TOP = 0.55;
  var strip = document.createElement('canvas');
  var sctx = strip.getContext('2d', { willReadFrequently: true });
  function onFrame(frame) {
    var W = frame.displayWidth, H = frame.displayHeight;
    var x0 = Math.floor(W * CFG.rl / 100), sw = Math.max(16, Math.floor(W * (CFG.rr - CFG.rl) / 100));
    var y0 = Math.floor(H * CFG.rt / 100), sh = Math.max(16, Math.floor(H * (CFG.rb - CFG.rt) / 100));
    var sc = Math.min(1.6, 2000 / W);
    var tw = Math.round(sw * sc), th = Math.round(sh * sc);
    if (strip.width !== tw || strip.height !== th) { strip.width = tw; strip.height = th; }
    sctx.drawImage(frame, x0, y0, sw, sh, 0, 0, tw, th);
    var SW = strip.width, SH = strip.height;
    var img = sctx.getImageData(0, 0, SW, SH), d = img.data, bright = 0;
    var rows = new Int32Array(SH), col = new Uint8Array(SW * SH), rx0 = new Int32Array(SH).fill(SW), rx1 = new Int32Array(SH).fill(-1);
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var mn = Math.min(r, g, b), mx = Math.max(r, g, b);
      var on = mn > 150 && (mx - mn) < 60;
      if (on) { bright++; var ry = (p / SW) | 0, rxx = p - ry * SW; rows[ry]++; if (rxx < rx0[ry]) rx0[ry] = rxx; if (rxx > rx1[ry]) rx1[ry] = rxx; }
      else if (mx > 175 && mx - mn >= 60) col[p] = 1;
      var v = on ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v;
    }
    // keep only row-bands that look like a line of text (not sky / lights / big white objects)
    var minRow = Math.max(3, SW * 0.004), y = 0, keepRows = new Uint8Array(SH), bands = 0;
    while (y < SH) {
      if (rows[y] < minRow) { y++; continue; }
      var a = y; while (y < SH && rows[y] >= minRow) y++;
      var bh = y - a, sum = 0; for (var q = a; q < y; q++) sum += rows[q];
      var dens = sum / (bh * SW);
      if (bh >= 8 * sc && bh <= 80 * sc && dens > 0.004 && dens < 0.35) {
        for (q = Math.max(0, a - 4); q < Math.min(SH, y + 4); q++) keepRows[q] = 1; bands++;
      }
    }
    if (bands) bright = 0;
    for (var yy = 0; bands && yy < SH; yy++) {
      if (keepRows[yy]) {
        bright += rows[yy];
        var lo = -1, hi = -1;
        for (var k = Math.max(0, yy - 12); k < Math.min(SH, yy + 12); k++) if (rx1[k] >= 0) { if (lo < 0 || rx0[k] < lo) lo = rx0[k]; if (rx1[k] > hi) hi = rx1[k]; }
        if (lo >= 0) {
          var ext = Math.round((hi - lo) * 0.35) + 20, xa = Math.max(0, lo - ext), xb = Math.min(SW - 1, hi + ext);
          for (var x2 = xa, o2 = (yy * SW + xa) * 4; x2 <= xb; x2++, o2 += 4) if (col[yy * SW + x2]) d[o2] = d[o2 + 1] = d[o2 + 2] = 0;
        }
        continue;
      }
      for (var xx = 0, o = yy * SW * 4; xx < SW; xx++, o += 4) d[o] = d[o + 1] = d[o + 2] = 255;
    }
    sctx.putImageData(img, 0, 0);
    if (CFG.dbg) thumb.getContext('2d').drawImage(strip, 0, 0, thumb.width, thumb.height);
    st.note = 'frame ' + W + 'x' + H + ' white=' + (100 * bright / (d.length / 4)).toFixed(1) + '%';
    if (bright < 60) { busy = false; noText(); show(); return; }
    SW_last = SW;
    ocr(strip, W, H, y0, sc);
  }
  var SW_last = 1000;

  // ---------- 3. OCR (tesseract.js) ----------
  var worker = null, workerReady = false, ocrRuns = 0;
  function recycleOcr() {
    if (recycleOcr.busy || typeof Tesseract === 'undefined') return;
    recycleOcr.busy = true;
    var nw;
    Tesseract.createWorker('eng', 1, {}).then(function (w) { nw = w; return w.setParameters(OCR_PARAMS); })
      .then(function () { var old = worker; worker = nw; workerReady = true; recycleOcr.busy = false; setTimeout(function () { try { old && old.terminate(); } catch (e) {} }, 3000); })
      .catch(function () { recycleOcr.busy = false; try { nw && nw.terminate(); } catch (e) {} });
  }
  var OCR_PARAMS = { tessedit_pageseg_mode: '6', preserve_interword_spaces: '1',
    tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?'-:;\"$%()&" };
  function initOcr() {
    if (typeof Tesseract === 'undefined') { st.note = 'tesseract not loaded'; show(); return; }
    Tesseract.createWorker('eng', 1, {}).then(function (w) {
      worker = w;
      return w.setParameters(OCR_PARAMS);
    }).then(function () { workerReady = true; st.note = 'OCR ready'; show(); })
      .catch(function (e) { st.ocrErr = String(e && e.message || e); initOcr.started = false; show(); });
  }
  var OCRFIX = [[/(^|[\s"(])[l|1](?=[\s'’]|$)/g, '$1I'], [/(^|[\s"(])[l|1]'/g, "$1I'"], [/\b0(?=[a-z])/g, 'o'], [/(?<=[a-z])0\b/g, 'o'],
    [/\brn(?=[aeiou])/g, 'm'], [/(?<=[a-z])rn(?=[a-z])/g, 'm'], [/\bvv/g, 'w'], [/\bIt'sa\b/g, "It's a"], [/(?<=[a-z])I(?=[a-z])/g, 'l'],
    [/\bscmewhere\b/g, 'somewhere'], [/^Mey\b/, 'Hey'], [/\bMey(?=[,.!?])/g, 'Hey'], [/\bSeanch\b/g, 'Search'], [/\bseanch\b/g, 'search'], [/\bOkey\b/g, 'Okay'], [/\bIet\b/g, 'let'], [/\bIet's\b/g, "let's"], [/\bLet'S\b/g, "Let's"], [/\bscme/g, 'some'], [/\bcf\b/g, 'of'], [/\btbe\b/g, 'the'], [/\btlie\b/g, 'the'], [/\bwbat\b/g, 'what'], [/\bh0w\b/g, 'how']];
  function clean(t) {
    t = t.replace(/[|_~`<>{}\[\]\\\/=+*#@^]/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
    t = t.replace(/^[^A-Za-z"'(]+/, '').replace(/[^A-Za-z.!?"')]+$/, function (m) { return /[.!?]/.test(m) ? m.replace(/[^.!?]/g, '') : ''; });
    for (var i = 0; i < OCRFIX.length; i++) t = t.replace(OCRFIX[i][0], OCRFIX[i][1]);
    t = t.replace(/(^|\s)[^\sIAaO](?=\s|$)/g, '$1').replace(/(^|\s)[a-z]{1,2}(?=\s+[A-Z])/g, function (m, a) { return /^(?:\s*)(a|an|to|of|in|on|at|is|it|be|we|go|so|no|do|my|me|he|by|up|us|or|if|oh|ah|uh|ok)$/.test(m.trim()) ? m : a; });
    t = t.replace(/^\s*[^A-Za-z"'(]+/, '').replace(/\s+/g, ' ').trim();
    t = t.replace(/\b([A-Z][a-z]*)\. ([a-z])/g, '$1, $2');
    var m0 = t.match(/^([A-Za-z]{1,4})\s+(?=[A-Z])/); if (m0 && typeof COMMON !== 'undefined' && !COMMON[m0[1].toLowerCase()]) t = t.slice(m0[0].length);
    return t;
  }
var COMMON = {"a":1,"about":1,"after":1,"again":1,"ah":1,"ain't":1,"all":1,"almost":1,"alone":1,"already":1,"also":1,"always":1,"am":1,"an":1,"and":1,"another":1,"any":1,"anything":1,"are":1,"around":1,"ass":1,"at":1,"away":1,"baby":1,"back":1,"bad":1,"be":1,"been":1,"before":1,"big":1,"bike":1,"bitch":1,"boss":1,"both":1,"boy":1,"break":1,"bro":1,"brother":1,"by":1,"call":1,"came":1,"can":1,"can't":1,"car":1,"cash":1,"close":1,"collect":1,"come":1,"cops":1,"could":1,"dad":1,"damn":1,"day":1,"dead":1,"deliver":1,"did":1,"didn't":1,"die":1,"do":1,"does":1,"don't":1,"done":1,"door":1,"down":1,"drive":1,"drop":1,"dude":1,"each":1,"easy":1,"enter":1,"escape":1,"ever":1,"everybody":1,"everyone":1,"everything":1,"fast":1,"few":1,"find":1,"fine":1,"first":1,"fix":1,"follow":1,"for":1,"friend":1,"from":1,"fuck":1,"fucking":1,"get":1,"girl":1,"give":1,"go":1,"going":1,"gone":1,"gonna":1,"good":1,"got":1,"gotta":1,"grab":1,"great":1,"gun":1,"guy":1,"guys":1,"had":1,"hard":1,"has":1,"hate":1,"have":1,"he":1,"he'll":1,"he's":1,"head":1,"hear":1,"hell":1,"help":1,"her":1,"here":1,"hers":1,"hey":1,"him":1,"his":1,"hold":1,"home":1,"homie":1,"house":1,"how":1,"how's":1,"hurry":1,"i":1,"i'd":1,"i'll":1,"i'm":1,"if":1,"in":1,"into":1,"is":1,"it":1,"it's":1,"its":1,"jason":1,"job":1,"just":1,"keep":1,"kill":1,"know":1,"last":1,"leave":1,"left":1,"let":1,"let's":1,"lift":1,"like":1,"listen":1,"little":1,"long":1,"look":1,"lose":1,"lot":1,"lots":1,"love":1,"lu":1,"lucia":1,"make":1,"man":1,"many":1,"maybe":1,"me":1,"men":1,"mine":1,"mom":1,"money":1,"more":1,"most":1,"move":1,"much":1,"my":1,"nah":1,"need":1,"never":1,"new":1,"next":1,"night":1,"no":1,"not":1,"nothing":1,"now":1,"of":1,"off":1,"office":1,"oh":1,"ok":1,"okay":1,"old":1,"on":1,"one":1,"only":1,"onto":1,"open":1,"or":1,"other":1,"our":1,"ours":1,"out":1,"over":1,"phone":1,"pick":1,"place":1,"please":1,"police":1,"pull":1,"push":1,"put":1,"quick":1,"quickly":1,"reach":1,"ready":1,"real":1,"really":1,"return":1,"right":1,"road":1,"room":1,"run":1,"safe":1,"said":1,"same":1,"saw":1,"say":1,"see":1,"she":1,"she's":1,"shit":1,"shoot":1,"should":1,"sister":1,"slow":1,"so":1,"some":1,"somebody":1,"someone":1,"something":1,"sorry":1,"speak":1,"still":1,"stop":1,"street":1,"sure":1,"take":1,"talk":1,"tell":1,"than":1,"thank":1,"thanks":1,"that":1,"that's":1,"the":1,"their":1,"them":1,"then":1,"there":1,"there's":1,"they":1,"they're":1,"thing":1,"things":1,"think":1,"this":1,"three":1,"through":1,"time":1,"to":1,"together":1,"too":1,"truck":1,"try":1,"trying":1,"two":1,"uh":1,"up":1,"us":1,"very":1,"wait":1,"wanna":1,"want":1,"was":1,"watch":1,"way":1,"we":1,"we'll":1,"we're":1,"well":1,"were":1,"what":1,"what's":1,"when":1,"where":1,"where's":1,"who":1,"who's":1,"why":1,"will":1,"window":1,"with":1,"won't":1,"work":1,"would":1,"yeah":1,"yep":1,"yes":1,"yo":1,"you":1,"you'll":1,"you're":1,"your":1,"yours":1};
  function realWords(t) {
    var ws = t.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
    var known = ws.filter(function (w) { return COMMON[w] || (w.length >= 4 && /[aeiouy]/.test(w) && !/[^aeiouy]{5}/.test(w)); }).length;
    return { n: ws.length, k: known };
  }
  function goodLine(t) {
    var rw = realWords(t);
    if (rw.n <= 3 && rw.k < Math.ceil(rw.n * 0.67)) return false; // "AV ma mop", "FY gd", "TE goof"
    if (rw.k < rw.n * 0.5) return false;
    var letters = (t.match(/[A-Za-z]/g) || []).length, lower = (t.match(/[a-z]/g) || []).length;
    var words = t.split(' ').filter(function (w) { return /[A-Za-z]{2,}/.test(w); }).length;
    return letters >= 4 && lower >= 2 && words >= 2 && letters / t.length > 0.5;
  }
  function sideLine(t) {
    var letters = (t.match(/[A-Za-z]/g) || []).length, lower = (t.match(/[a-z]/g) || []).length;
    return letters >= 4 && lower >= 2 && letters / t.length > 0.5;
  }
  function ocr(cv, W, H, y0, sc) {
    if (!workerReady) { busy = false; return; }
    var t0 = Date.now();
    worker.recognize(cv).then(function (res) {
      st.ocrMs = Date.now() - t0;
      ocrRuns++;
      if (ocrRuns % 100 === 0) recycleOcr();
      var lines = (res.data.lines || []).filter(function (l) { return l.confidence >= 30; })
        .map(function (l) { return { t: clean(l.text), b: l.bbox }; }).filter(function (l) { return goodLine(l.t); });
      busy = false;
      if (!lines.length) { noText(); show(); return; }
      lines.sort(function (a, b) { return a.b.y0 - b.b.y0; });
      var blocks = [[lines[0]]];
      for (var bi = 1; bi < lines.length; bi++) {
        var pv = lines[bi - 1], cu = lines[bi], lh = Math.max(8, pv.b.y1 - pv.b.y0), gap = cu.b.y0 - pv.b.y1;
        var pc = (pv.b.x0 + pv.b.x1) / 2, cc = (cu.b.x0 + cu.b.x1) / 2;
        if (gap > lh * 0.9 || Math.abs(pc - cc) > SW_last * 0.25) blocks.push([cu]); else blocks[blocks.length - 1].push(cu);
      }
      var texts = blocks.map(function (bl) { return bl.map(function (l) { return l.t; }).join(' '); });
      var top = lines[0].b.y0;
      var bot = Math.max.apply(null, lines.map(function (l) { return l.b.y1; }));
      onText(texts, (y0 + top / sc) / H, (y0 + bot / sc) / H);
      show();
    }).catch(function (e) { busy = false; st.note = 'OCR error ' + e; show(); });
  }

  // ---------- 4. translate ----------
  var GLOSS = {"keep right":"خليك عاليمين","keep left":"خليك عالشمال","turn right":"لف يمين","turn left":"لف شمال","get in":"طلاع","get in the car":"طلاع عالسيارة","get out":"انزل","take cover":"تخبّى","lose the cops":"ضيّع الشرطة","lose the police":"ضيّع الشرطة","follow me":"لحقني","watch out":"انتبه","let's go":"يلّا نمشي","come on":"يلّا","hold on":"استنى شوي","wasted":"متت","busted":"انمسكت","mission passed":"نجحت المهمة","mission failed":"فشلت المهمة","pull over":"صفّ عجنب","stay here":"خليك هون","go to the marker":"روح عالعلامة"};
  var cacheN = 0, cache = {}, lastNorm = '', seq = 0;
  function norm(t) { return t.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function sim(a, b) {
    if (!a || !b) return 0; if (a === b) return 1;
    var prev = [], i, j; for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) { var cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur; }
    return 1 - prev[b.length] / Math.max(a.length, b.length);
  }
  // American slang -> plain English so the translator gets it right
  var SLANG = [
    ["what the fuck", "what the hell"], ["the fuck", ""], ["fuck up", "mess up"], ["fucked up", "messed up"], ["fucks up", "messes up"], ["fuck it", "forget it"], ["fuck off", "go away"], ["fuck this", "I hate this"], ["fuck that", "no way"], ["fuck yeah", "hell yes"], ["fuck no", "hell no"],
    ["oh shit", "oh no"], ["holy shit", "wow"], ["bullshit", "nonsense"], ["piece of shit", "worthless person"], ["no shit", "obviously"], ["shit's", "things are"], ["this shit", "this thing"], ["that shit", "that thing"], ["son of a bitch", "bastard"], ["motherfucker", "bastard"], ["motherfuckers", "bastards"], ["dumbass", "idiot"], ["jackass", "idiot"],
    ["we're on the clock", "we are short on time"], ["on the clock", "short on time"], ["we're in", "we got inside"], ["we are in", "we got inside"], ["ease up", "slow down"], ["my man", "my friend"], ["what you say", "what do you say"], ["you good", "are you okay"], ["we good", "are we okay"],
    ["hard right", "turn sharply right"], ["hard left", "turn sharply left"], ["we got this", "we can do this"], ["you got this", "you can do it"], ["lose 'em", "escape from them"], ["lose them", "escape from them"],
    ["step on it", "drive faster"], ["floor it", "drive faster"], ["punch it", "drive faster"], ["hit the gas", "drive faster"], ["get outta here", "get out of here"], ["move it", "hurry up"], ["let's roll", "let's go"], ["we're good", "we are safe"],
    ["take him out", "kill him"], ["take 'em out", "kill them"], ["take them out", "kill them"], ["waste him", "kill him"], ["smoke him", "kill him"], ["light him up", "shoot him"], ["lay low", "hide for a while"], ["heat's off", "police stopped chasing"], ["the heat", "the police"],
    ["no cap", "seriously"], ["deadass", "seriously"], ["for real", "seriously"], ["fr", "seriously"], ["on god", "I swear"], ["on my mama", "I swear"], ["ong", "I swear"],
    ["finna", "going to"], ["tryna", "trying to"], ["gonna", "going to"], ["wanna", "want to"], ["gotta", "have to"], ["hafta", "have to"], ["oughta", "ought to"], ["outta", "out of"],
    ["lemme", "let me"], ["gimme", "give me"], ["dunno", "don't know"], ["kinda", "kind of"], ["sorta", "sort of"], ["lotta", "lot of"], ["coulda", "could have"], ["shoulda", "should have"], ["woulda", "would have"],
    ["ain't", "is not"], ["y'all", "you guys"], ["ya'll", "you guys"], ["ya", "you"], ["yer", "your"], ["'em", "them"], ["cuz", "because"], ["'cause", "because"], ["cause", "because"], ["til", "until"], ["'til", "until"],
    ["nah", "no"], ["nope", "no"], ["yeah", "yes"], ["yep", "yes"], ["yup", "yes"], ["aight", "alright"], ["ight", "alright"], ["a'ight", "alright"], ["iight", "alright"],
    ["bro", "brother"], ["bruh", "man"], ["dawg", "man"], ["homie", "friend"], ["homeboy", "friend"], ["fam", "friend"], ["dude", "man"], ["shawty", "girl"],
    ["cops", "police"], ["po-po", "police"], ["popo", "police"], ["five-o", "police"], ["5-0", "police"], ["feds", "federal agents"],
    ["opps", "enemies"], ["opp", "enemy"], ["beef", "conflict"], ["snitch", "informer"], ["strap", "gun"], ["strapped", "armed"], ["blicky", "gun"], ["glizzy", "pistol"],
    ["whip", "car"], ["crib", "house"], ["bread", "money"], ["racks", "thousands of dollars"], ["rack", "thousand dollars"], ["bands", "thousands of dollars"], ["stacks", "money"], ["guap", "money"], ["cheddar", "money"], ["bucks", "dollars"],
    ["lit", "amazing"], ["say less", "understood"], ["my bad", "sorry"], ["my b", "sorry"], ["salty", "upset"], ["sus", "suspicious"], ["lowkey", "secretly"], ["highkey", "really"], ["shook", "scared"], ["tripping", "acting crazy"], ["trippin'", "acting crazy"], ["trippin", "acting crazy"], ["buggin'", "acting crazy"], ["buggin", "acting crazy"],
    ["chill", "relax"], ["chill out", "calm down"], ["dip", "leave"], ["bounce", "leave"], ["peace out", "goodbye"], ["hit me up", "contact me"], ["hit you up", "contact you"], ["what's good", "how are you"], ["what's up", "how are you"], ["wassup", "how are you"], ["sup", "how are you"],
    ["slippin'", "not paying attention"], ["slippin", "not paying attention"], ["catch you slippin'", "catch you off guard"], ["catch you slipping", "catch you off guard"], ["got your back", "support you"], ["I got you", "I will help you"], ["hella", "very"], ["wack", "lame"], ["finesse", "trick"], ["hustle", "work hard"], ["heist", "robbery"], ["hit a lick", "do a robbery"],
    ["frickin'", ""], ["freakin'", ""], ["friggin'", ""], ["fuckin'", ""], ["fucking", ""], ["effing", ""],
    ["'bout", "about"], ["'round", "around"], ["nothin'", "nothing"], ["somethin'", "something"], ["doin'", "doing"], ["goin'", "going"], ["talkin'", "talking"], ["lookin'", "looking"], ["messin'", "messing"], ["comin'", "coming"], ["sayin'", "saying"], ["gettin'", "getting"], ["makin'", "making"], ["runnin'", "running"], ["playin'", "playing"], ["fixin'", "about"]
  ];
  var SLANG_RE = SLANG.slice().sort(function (a, b) { return b[0].length - a[0].length; }).map(function (p) {
    return [new RegExp("(^|[^A-Za-z'])" + p[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "(?![A-Za-z'])", 'gi'), p[1]];
  });
  function prep(t) {
    for (var i = 0; i < SLANG_RE.length; i++) t = t.replace(SLANG_RE[i][0], function (m, a) { return a + SLANG_RE[i][1]; });
    t = t.replace(/(\w)in'(?![A-Za-z])/g, '$1ing').replace(/(^|[.!?]\s+)(have to|going to|trying to|want to)\b/gi, function (m, p, v) { return p + 'I ' + v.toLowerCase(); }).replace(/(^|[.!?]\s+)(gotta|wanna|gonna|tryna|finna)\b/gi, '$1I $2');
    t = t.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/^[,\s]+/, '').trim();
    return t;
  }
  var ENG = [
    { id: 'g1', bad: 0, url: function (q) { return 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=' + q; },
      get: function (j) { return j[0].map(function (x) { return x[0]; }).join(''); } },
    { id: 'g2', bad: 0, url: function (q) { return 'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=ar&q=' + q; },
      get: function (j) { var x = j[0]; if (Array.isArray(x)) x = x[0]; if (j.sentences) x = j.sentences.map(function (s) { return s.trans || ''; }).join(''); return String(x); } },
    { id: 'g3', bad: 0, url: function (q) { return 'https://translate.googleapis.com/translate_a/t?client=gtx&sl=en&tl=ar&q=' + q; },
      get: function (j) { var x = j[0]; if (Array.isArray(x)) x = x[0]; return String(x); } },
    { id: 'mm', bad: 0, url: function (q) { return 'https://api.mymemory.translated.net/get?langpair=en|ar&q=' + q; },
      get: function (j) { return j.responseData.translatedText; } }
  ];
  st.trOk = 0; st.trFail = 0; st.trVia = ''; st.trErr = '';
  function fetchT(url, ms) {
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tm = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, ms);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(tm); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
      function (e) { clearTimeout(tm); throw e; });
  }
  function translate(t, cb) {
    var n = norm(t);
    if (GLOSS[n]) return cb(GLOSS[n]);
    if (cache[t]) return cb(cache[t]);
    var q = encodeURIComponent(prep(t)), now = Date.now(), order = ENG.filter(function (e) { return e.bad < now; });
    if (!order.length) { ENG.forEach(function (e) { e.bad = 0; }); order = ENG.slice(); }
    (function next(i) {
      if (i >= order.length) { st.trFail++; show(); return cb(''); }
      var e = order[i];
      fetchT(e.url(q), 2500).then(function (j) {
        var ar = e.get(j); if (!ar || !/[\u0600-\u06FF]/.test(ar)) throw new Error('empty');
        st.trOk++; st.trVia = e.id; cacheN++; if (cacheN > 500) { cache = {}; cacheN = 0; } cache[t] = ar; cb(ar);
      }).catch(function (err) {
        st.trErr = e.id + ' ' + String(err && err.message || err).slice(0, 40);
        e.bad = Date.now() + (/429|403/.test(st.trErr) ? 300000 : 30000);
        next(i + 1);
      });
    })(0);
  }
  function onText(texts, topFrac, botFrac) {
    st.lastText = Date.now();
    if (typeof texts === 'string') texts = [texts];
    var text = texts.join(' | ');
    var n = norm(text);
    if (sim(n, lastNorm) > 0.8) return;
    lastNorm = n; st.en = text;
    var my = ++seq, out = new Array(texts.length), left = texts.length;
    texts.forEach(function (t, i) {
      translate(t, function (ar) {
        out[i] = ar; if (--left > 0 || my !== seq) return;
        var all = out.filter(Boolean).join('\n');
        st.ar = all; if (setOpen || !all) return;
        setSubText(all); sub.style.display = 'block';
        placeSub(topFrac, botFrac);
        show();
      });
    });
  }
  function noText() {
    if (sub.style.display !== 'none' && Date.now() - st.lastText > 700 + CFG.hold * 1000 && !setOpen) { sub.style.display = 'none'; lastNorm = ''; }
  }

  setTimeout(function tryInit() { if (typeof Tesseract === 'undefined') return setTimeout(tryInit, 1000); if (!initOcr.started) { initOcr.started = true; initOcr(); } }, 500);
  // ---------- auto connect: open the app -> it wakes the PS5 and starts the stream by itself; reconnects after a drop ----------
  var AUTO = { started: false, lastBack: 0, tries: 0, was: false, quitAt: 0, stableSince: 0 };
  document.addEventListener('keydown', function (e) { if (e.keyCode === 10009 || e.keyCode === 8) AUTO.lastBack = Date.now(); }, true);
  function pairedCard() {
    var cards = document.querySelectorAll('#console-list .console-card');
    for (var i = 0; i < cards.length; i++) { var c = cards[i]; if (c.dataset.paired === '1' && c.offsetParent !== null) return c; }
    return null;
  }
  var lastTry = 0;
  setInterval(function () {
    var now = Date.now(), live = now - lastPktAt < 5000;
    if (live && !liveSince) liveSince = now; if (!live) liveSince = 0;
    // picture stuck while packets still arrive = only OUR decoder is stuck: fix it locally, the PS5 link is never touched
    var stall = (live && liveSince) ? now - Math.max(lastOutAt, liveSince) : 0;
    if (stall > 5000 && now - lrAt > 5000) {
      lrAt = now; st.lr = (st.lr || 0) + 1; st.note = 'decoder reset #' + st.lr;
      try { decoder && decoder.close(); } catch (e) {} decoder = null; needKey = true;
      if (stall > 10000) avcForce = true; // no key frame came: restart on the next frame of any kind
      lastAsk = 0; askIdr();
    }
    // last resort only (should practically never happen): 3 minutes with packets but not one picture
    if (live && hdmiMode && !setOpen && stall > 180000 && now - wdAt > 300000) {
      wdAt = now; st.wd = (st.wd || 0) + 1; st.note = 'restart link #' + st.wd; lastTry = 0; AUTO.tries = 0; liveSince = 0;
      try { var ev = new KeyboardEvent('keydown', { bubbles: true }); Object.defineProperty(ev, 'keyCode', { get: function () { return 413; } }); document.dispatchEvent(ev); } catch (e) {}
      return;
    }
    if (live) {
      if (!AUTO.was) { AUTO.was = true; AUTO.stableSince = now; }
      if (now - AUTO.stableSince > 60000) AUTO.tries = 0;
      return;
    }
    if (AUTO.was) { AUTO.was = false; AUTO.dropAt = now; }
    if (now - lastTry < 15000 || AUTO.tries >= 6) return;
    if (now - AUTO.lastBack < 8000) return;
    if (AUTO.started && AUTO.dropAt && now - AUTO.dropAt < 3000) return;
    var card = pairedCard(); if (!card) return;
    AUTO.started = true; AUTO.tries++; lastTry = now;
    st.note = 'auto connect #' + AUTO.tries; show();
    try { card.click(); } catch (e) { st.note = 'auto ' + e.message; }
  }, 1000);


  // ---------- remote diagnostics: status goes to ntfy.sh so the developer can watch what happens ----------
  var T0 = Date.now(), TOPIC = 'fawaz-tv-k3x9q7m2wz', lastErr = '', cpuLoad = -1, tfail = '', tseq = 0;
  function sysMem() { try { return Math.round(tizen.systeminfo.getAvailableMemory() / 1048576) + '/' + Math.round(tizen.systeminfo.getTotalMemory() / 1048576); } catch (e) { return 'x'; } }
  function pollCpu() { try { tizen.systeminfo.getPropertyValue('CPU', function (c) { cpuLoad = Math.round(c.load * 100); }, function () {}); } catch (e) {} }
  function tsend(kind, extra) {
    try {
      var m = (performance && performance.memory) ? Math.round(performance.memory.usedJSHeapSize / 1048576) + '/' + Math.round(performance.memory.jsHeapSizeLimit / 1048576) + 'MB' : '?';
      var o = { k: kind, v: '0.6.1', n: ++tseq, tf: tfail, sys: sysMem(), cpu: cpuLoad, pkt: Math.round((Date.now() - lastPktAt) / 1000), scr: (document.querySelector('.screen.active, .screen:not(.hidden)') || {}).id || '', up: Math.round((Date.now() - T0) / 1000), mem: m,
        strm: (typeof state !== 'undefined' && state) ? !!state.streaming : null,
        frames: st.frames, keys: st.grabs, rec: st.recov, q: decoder ? decoder.decodeQueueSize : -1,
        ocr: workerReady ? 'ready' : 'load', runs: ocrRuns, ocrMs: st.ocrMs, dec: st.decErr, note: st.note, hdmi: st.hdmi, en: (st.en || '').slice(0, 60), ar: (st.ar || '').slice(0, 40), wd: st.wd || 0, lr: st.lr || 0, pk: pkN, ky: kyN, hkw: (typeof hk !== 'undefined') ? String(hk.installed).slice(-24) : '', drops: st.drops || 0, maxDown: st.maxDown || 0, tr: st.trOk + '/' + st.trFail + ' ' + st.trVia + ' ' + st.trErr,
        hook: (typeof hk !== 'undefined') ? hk.calls : -1, auto: AUTO.tries, err: lastErr };
      pkN = 0; kyN = 0;
      if (extra) o.x = extra;
      var body = JSON.stringify(o);
      var host = 'https://ntfy.sh/'; // 250 messages/day per house: summary every 6 min
      if (kind === 'pagehide' || kind === 'visibility' || kind === 'unload') { try { if (navigator.sendBeacon && navigator.sendBeacon(host + TOPIC, body)) return; } catch (x) {} }
      fetch(host + TOPIC, { method: 'POST', body: body, keepalive: true }).then(function (r) { if (!r.ok) tfail = 'HTTP ' + r.status; }).catch(function (e) { tfail = String(e).slice(0, 30); });
    } catch (e) {}
  }
  window.addEventListener('error', function (e) { lastErr = String(e && (e.message || e.type)) + ' @' + (e && e.filename ? String(e.filename).split('/').pop() + ':' + e.lineno : ''); if (Date.now() - (tsend.lastE || 0) > 600000) { tsend.lastE = Date.now(); tsend('error'); } });
  window.addEventListener('unhandledrejection', function (e) { lastErr = 'promise: ' + String(e && e.reason && (e.reason.message || e.reason)); });
  document.addEventListener('visibilitychange', function () { tsend('visibility', document.hidden ? 'hidden' : 'visible'); });
  window.addEventListener('pagehide', function () { tsend('pagehide'); });
  setTimeout(function () { tsend('boot'); }, 60000);
  window.addEventListener('beforeunload', function () { tsend('unload'); });
  try { tizen.systeminfo.addPropertyValueChangeListener('MEMORY', function (m) { if (Date.now() - (tsend.lastL || 0) > 600000) { tsend.lastL = Date.now(); tsend('lowmem', m.status); } }); } catch (e) {}
  setInterval(function () { pollCpu(); }, 15000); setInterval(function () { tsend('tick'); }, 360000);

  // ---------- 5. loop ----------
  var downSince = 0;
  var pill = document.createElement('div'); pill.id = 'fzpill'; pill.textContent = '⟳ الترجمة عم ترجع…';
  pill.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483646;background:rgba(0,0,0,.55);color:#fff;font:600 22px sans-serif;padding:8px 16px;border-radius:20px;display:none;direction:rtl';
  document.body.appendChild(pill);
  var qcss = document.createElement('style');
  qcss.textContent = 'body.fz-quiet .screen,body.fz-quiet .modal,body.fz-quiet .dialog,body.fz-quiet #stream-overlay{visibility:hidden!important}body.fz-quiet{background:transparent!important}';
  document.head.appendChild(qcss);
  setInterval(function () {
    var v = document.getElementById('stream-video');
    var streaming = (Date.now() - lastPktAt < 4000) || (v && v.videoWidth > 0 && !v.paused); // packets keep coming even when the TV player is starved in HDMI mode
    var nowL = Date.now();
    if (!streaming) {
      if (!setOpen) { sub.style.display = 'none'; sideL.el.style.display = 'none'; sideR.el.style.display = 'none'; }
      if (!downSince) { downSince = nowL; st.drops = (st.drops || 0) + (hdmiOn ? 1 : 0); }
      // a short drop (link restart, Wi-Fi hiccup): keep the game on screen, reconnect quietly behind it
      if (hdmiOn && nowL - downSince < 90000 && nowL - AUTO.lastBack > 4000) { document.body.classList.add('fz-quiet'); pill.style.display = 'block'; return; }
      document.body.classList.remove('fz-quiet'); pill.style.display = 'none'; hdmiStop(); return;
    }
    if (downSince) { st.maxDown = Math.max(st.maxDown || 0, Math.round((nowL - downSince) / 1000)); downSince = 0; }
    document.body.classList.remove('fz-quiet'); pill.style.display = 'none';
    if (hdmiMode) { hdmiStart(); v.muted = true; } else { v.muted = false; }
    if (busy && Date.now() - lastProc > 6000) busy = false;
  }, 150);

  // Blue key could toggle debug later; keep visible for the test build.
})();

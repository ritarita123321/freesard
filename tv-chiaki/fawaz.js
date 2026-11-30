/* FAWAZ inside Chiaki: grab key frames -> decode (WebCodecs) -> OCR -> translate -> overlay */
(function () {
  'use strict';
  var DBG = true;
  try {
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

  var sub = document.createElement('div');
  sub.style.cssText = 'position:fixed;left:50%;bottom:220px;transform:translateX(-50%);z-index:99998;max-width:1500px;' +
    'padding:14px 30px;border-radius:18px;background:rgba(12,10,30,.72);color:#fff;font:bold 44px/1.35 "Noto Sans Arabic","Tahoma",sans-serif;' +
    'text-align:center;direction:rtl;text-shadow:0 2px 6px #000;box-shadow:0 0 0 2px rgba(255,79,163,.6),0 8px 30px rgba(0,0,0,.5);display:none';
  document.body.appendChild(sub);

  var st = { grabs: 0, frames: 0, decErr: '', ocrMs: 0, en: '', ar: '', note: '', lastText: 0 };
  function show() {
    if (!DBG) return;
    dbgText.textContent = 'hook: ' + (typeof hk !== 'undefined' ? hk.installed + ' calls=' + hk.calls + ' keys=' + hk.keys + '\n' + hk.info + '\napi: ' + hk.api  : '') + '\n' + 'FAWAZ  keys=' + st.grabs + ' frames=' + st.frames + ' rec=' + st.recov + ' codec=' + curCodec + ' hw=' + st.hw + ' hevcOK=' + st.hevcOk + ' q=' + (decoder ? decoder.decodeQueueSize : '-') + ' drop=' + qDrop + ' ocr=' + st.ocrMs + 'ms\n' +
      (st.decErr ? 'decoder: ' + st.decErr + '\n' : '') + (st.note ? st.note + '\n' : '') +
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
    tizen.tvwindow.show(function () { cb && cb(); }, function (e) { st.note = 'tvwindow: ' + e.message; show(); },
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
        st.note = 'HDMI view: ' + (cur ? cur.type + ' ' + (cur.number || '') : '?'); show();
        if (cur && cur.type === 'HDMI') return;
        tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (vs) {
          var list = (vs && vs.connected) || [];
          for (var i = 0; i < list.length; i++) if (list[i].type === 'HDMI') {
            tizen.tvwindow.setSource(list[i], function () { tvwShow(); }, function (e) { st.note = 'setSource: ' + e.message; show(); });
            return;
          }
          st.note = 'no HDMI connected'; show();
        });
      });
    } catch (e) { st.note = 'HDMI error ' + e.message; show(); }
  }
  function hdmiStop() {
    if (!hdmiOn) return;
    hdmiOn = false;
    document.body.classList.remove('fz-hdmi');
    try { fzbc.postMessage('hdmi0'); } catch (e) {}
    try { tizen.tvwindow.hide(function () {}, function () {}, 'MAIN'); } catch (e) {}
  }
  try { tizen.tvinputdevice.registerKey('ColorF0Red'); } catch (e) {}
  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 403) { // RED: switch HDMI picture <-> stream picture
      hdmiMode = !hdmiMode;
      try { localStorage.setItem('fz_hdmi2', hdmiMode ? '1' : '0'); } catch (x) {}
      if (!hdmiMode) hdmiStop();
      st.note = hdmiMode ? 'HDMI mode ON (red key)' : 'Stream mode (red key)'; show();
    }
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
  } catch (e) { hk.installed = 'no BroadcastChannel'; }

  // ---------- 1. decode the whole stream (WebCodecs), look at ~1 frame per second ----------
  var decTry = 0, decoder = null, ts = 0, busy = false, lastGrab = 0, curCodec = '', needKey = true, lastProc = 0, qDrop = 0;
  var full = document.createElement('canvas');
  var fctx = full.getContext('2d', { willReadFrequently: true });
  function codecStr(c) { return c === 'hevc' ? 'hev1.1.6.L153.B0' : 'avc1.640028'; }
  function makeDecoder() {
    if (typeof VideoDecoder === 'undefined') { st.decErr = 'no WebCodecs on this TV'; return null; }
    var d = new VideoDecoder({
      output: function (frame) {
        st.frames++;
        var now = Date.now();
        if (!busy && now - lastProc > 900) { lastProc = now; busy = true; try { onFrame(frame); } catch (e) { busy = false; st.note = 'frame ' + e.message; } }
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
  function onPkt(bytes, key, codec) {
    if (codec && codec !== curCodec) { curCodec = codec; try { decoder && decoder.close(); } catch (e) {} decoder = null; needKey = true; psHdr = null; }
    if (key) { var p = extractPS(bytes, curCodec); if (p) psHdr = p; }
    var asKey = key;
    if (needKey && !key) {
      // the PS5 sends only one IDR (intra refresh), so restart on a normal frame with SPS/PPS in front
      if (!psHdr) return;
      var m = new Uint8Array(psHdr.length + bytes.length); m.set(psHdr, 0); m.set(bytes, psHdr.length);
      bytes = m; asKey = true; st.recov++;
    }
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
    full.width = W; full.height = H;
    fctx.drawImage(frame, 0, 0, W, H);
    var y0 = Math.floor(H * TOP), sh = H - y0;
    var sc = Math.min(1.6, 2000 / W);
    strip.width = Math.round(W * sc); strip.height = Math.round(sh * sc);
    sctx.drawImage(full, 0, y0, W, sh, 0, 0, strip.width, strip.height);
    var img = sctx.getImageData(0, 0, strip.width, strip.height), d = img.data, bright = 0;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var mn = Math.min(r, g, b), mx = Math.max(r, g, b);
      var on = mn > 165 && (mx - mn) < 50;
      if (on) bright++;
      var v = on ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v;
    }
    sctx.putImageData(img, 0, 0);
    var tctx = thumb.getContext('2d');
    tctx.drawImage(full, 0, y0, W, sh, 0, 0, thumb.width, thumb.height);
    st.note = 'frame ' + W + 'x' + H + ' white=' + (100 * bright / (d.length / 4)).toFixed(1) + '%';
    if (bright < 60) { busy = false; noText(); show(); return; }
    ocr(strip, W, H, y0, sc);
  }

  // ---------- 3. OCR (tesseract.js) ----------
  var worker = null, workerReady = false;
  function initOcr() {
    if (typeof Tesseract === 'undefined') { st.note = 'tesseract not loaded'; show(); return; }
    Tesseract.createWorker('eng', 1, {}).then(function (w) {
      worker = w;
      return w.setParameters({
        tessedit_pageseg_mode: '6',
        tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?'-:;\"$%()&"
      });
    }).then(function () { workerReady = true; st.note = 'OCR ready'; show(); })
      .catch(function (e) { st.note = 'OCR init failed: ' + (e && e.message || e); show(); });
  }
  function clean(t) {
    return t.replace(/[|_~`<>{}\[\]\\\/=+*#@^]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function goodLine(t) {
    var letters = (t.match(/[A-Za-z]/g) || []).length, lower = (t.match(/[a-z]/g) || []).length;
    var words = t.split(' ').filter(function (w) { return /[A-Za-z]{2,}/.test(w); }).length;
    return letters >= 4 && lower >= 2 && words >= 2 && letters / t.length > 0.55;
  }
  function ocr(cv, W, H, y0, sc) {
    if (!workerReady) { busy = false; return; }
    var t0 = Date.now();
    worker.recognize(cv).then(function (res) {
      st.ocrMs = Date.now() - t0;
      var lines = (res.data.lines || []).filter(function (l) { return l.confidence >= 45; })
        .map(function (l) { return { t: clean(l.text), b: l.bbox }; }).filter(function (l) { return goodLine(l.t); });
      busy = false;
      if (!lines.length) { noText(); show(); return; }
      var text = lines.map(function (l) { return l.t; }).join(' ');
      var top = Math.min.apply(null, lines.map(function (l) { return l.b.y0; }));
      var screenTop = (y0 + top / sc) / H; // 0..1 of video height
      onText(text, screenTop);
      show();
    }).catch(function (e) { busy = false; st.note = 'OCR error ' + e; show(); });
  }

  // ---------- 4. translate ----------
  var GLOSS = {"keep right":"خليك عاليمين","keep left":"خليك عالشمال","turn right":"لف يمين","turn left":"لف شمال","get in":"طلاع","get in the car":"طلاع عالسيارة","get out":"انزل","take cover":"تخبّى","lose the cops":"ضيّع الشرطة","lose the police":"ضيّع الشرطة","follow me":"لحقني","watch out":"انتبه","let's go":"يلّا نمشي","come on":"يلّا","hold on":"استنى شوي","wasted":"متت","busted":"انمسكت","mission passed":"نجحت المهمة","mission failed":"فشلت المهمة","pull over":"صفّ عجنب","stay here":"خليك هون","go to the marker":"روح عالعلامة"};
  var cache = {}, lastNorm = '', seq = 0;
  function norm(t) { return t.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function sim(a, b) {
    if (!a || !b) return 0; if (a === b) return 1;
    var prev = [], i, j; for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) { var cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur; }
    return 1 - prev[b.length] / Math.max(a.length, b.length);
  }
  function prep(t) {
    return t.replace(/\bcops\b/gi, 'police').replace(/\bgonna\b/gi, 'going to').replace(/\bwanna\b/gi, 'want to')
      .replace(/\bgotta\b/gi, 'have to').replace(/\bain't\b/gi, 'is not').replace(/\byeah\b/gi, 'yes');
  }
  function translate(t, cb) {
    var n = norm(t);
    if (GLOSS[n]) return cb(GLOSS[n]);
    if (cache[t]) return cb(cache[t]);
    fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=' + encodeURIComponent(prep(t)))
      .then(function (r) { return r.json(); })
      .then(function (j) { var ar = j[0].map(function (x) { return x[0]; }).join(''); cache[t] = ar; cb(ar); })
      .catch(function (e) { st.note = 'translate error ' + e; show(); });
  }
  function onText(text, topFrac) {
    st.lastText = Date.now();
    var n = norm(text);
    if (sim(n, lastNorm) > 0.8) return;
    lastNorm = n; st.en = text;
    var my = ++seq;
    translate(text, function (ar) {
      if (my !== seq) return;
      st.ar = ar; sub.textContent = ar; sub.style.display = 'block';
      var v = document.getElementById('stream-video');
      var r = v ? v.getBoundingClientRect() : { top: 0, height: window.innerHeight };
      var yPx = r.top + topFrac * r.height;
      sub.style.bottom = Math.max(20, window.innerHeight - yPx + 16) + 'px';
      show();
    });
  }
  function noText() {
    if (sub.style.display !== 'none' && Date.now() - st.lastText > 2200) { sub.style.display = 'none'; lastNorm = ''; }
  }

  // ---------- 5. loop ----------
  setInterval(function () {
    var v = document.getElementById('stream-video');
    var streaming = v && v.videoWidth > 0 && !v.paused;
    if (!streaming) { sub.style.display = 'none'; hdmiStop(); return; }
    if (hdmiMode) { hdmiStart(); v.muted = true; } else { v.muted = false; }
    if (!worker && typeof Tesseract !== 'undefined' && !initOcr.started) { initOcr.started = true; initOcr(); }
    if (busy && Date.now() - lastProc > 6000) busy = false;
  }, 150);

  // Blue key could toggle debug later; keep visible for the test build.
})();

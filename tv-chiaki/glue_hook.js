
/* FAWAZ glue hook: runs in the page AND in every pthread worker */
(function () {
  try {
    if (typeof EmssCommon === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    var bc = new BroadcastChannel('fawaz');
    var want = false, forced = false, calls = 0, keys = 0, vids = 0, lastStat = 0, kinds = '';
    bc.onmessage = function (e) { if (e.data === 'want') { want = true; forced = false; } };
    function u8of(r) {
      if (!r) return null;
      if (r instanceof Uint8Array) return r;
      if (r instanceof ArrayBuffer) return new Uint8Array(r);
      if (ArrayBuffer.isView(r)) return new Uint8Array(r.buffer, r.byteOffset, r.byteLength);
      if (typeof r === 'object') { for (var k in r) { var v = r[k]; if (v && (v instanceof Uint8Array || ArrayBuffer.isView(v) || v instanceof ArrayBuffer)) return u8of(v); } }
      return null;
    }
    function startCode(u) { return u.length > 5 && u[0] === 0 && u[1] === 0 && (u[2] === 1 || (u[2] === 0 && u[3] === 1)); }
    function isIdr(u) {
      var n = Math.min(u.length - 4, 8192);
      for (var i = 0; i < n; i++) if (u[i] === 0 && u[i + 1] === 0 && (u[i + 2] === 1 || (u[i + 2] === 0 && u[i + 3] === 1))) {
        var o = u[i + 2] === 1 ? i + 3 : i + 4; if ((u[o] & 0x1f) === 5) return true;
      }
      return false;
    }
    var hooked = [];
    Object.keys(EmssCommon).forEach(function (k) {
      if (!/^_makePacketData/.test(k) || typeof EmssCommon[k] !== 'function') return;
      var orig = EmssCommon[k];
      hooked.push(k);
      EmssCommon[k] = function () {
        var r = orig.apply(this, arguments);
        calls++;
        try {
          var u = u8of(r);
          if (!kinds && r) kinds = (r.constructor && r.constructor.name) + (u ? '[' + u.length + ']' : '');
          if (u && startCode(u)) {
            vids++;
            var key = isIdr(u);
            if (key) keys++;
            if (want) {
              if (key) { want = false; bc.postMessage({ frame: u.slice(0) }); }
              else if (!forced) { forced = true; throw new Error('fawaz: request IDR'); }
            }
          }
        } catch (e) { if (e && /fawaz/.test(e.message)) throw e; }
        var now = Date.now();
        if (now - lastStat > 2000) { lastStat = now; bc.postMessage({ stat: { calls: calls, vids: vids, keys: keys, kinds: kinds, hooked: hooked.join(',') } }); }
        return r;
      };
    });
    if (hooked.length) bc.postMessage({ stat: { calls: 0, vids: 0, keys: 0, kinds: 'hooked in ' + (typeof window === 'undefined' ? 'worker' : 'page'), hooked: hooked.join(',') } });
  } catch (e) {}
})();

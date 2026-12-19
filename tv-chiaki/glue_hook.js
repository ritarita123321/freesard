
/* FAWAZ glue hook: runs in the page AND in every pthread worker */
(function () {
  try {
    if (typeof EmssCommon === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    var bc = new BroadcastChannel('fawaz');
    var want = false, forced = false, calls = 0, keys = 0, vids = 0, lastStat = 0, kinds = '', codec = '', nalSeen = {}, hdr = null;
    var sending = false;
    // packets go on their own channel, opened only in the thread that really carries video,
    // so the 16 chiaki threads don't each receive (and copy) every video packet
    var vc = null;
    function vpost(m) { if (!vc) vc = new BroadcastChannel('fawazv'); vc.postMessage(m); }
    var skip = false, dropNext = false, wrap = 0, sk = 0;
    // HDMI mode: swallow non-key packets INSIDE the player call so chiaki sees success
    // (throwing made chiaki report a corrupt frame to the PS5 ~60 times a second -> stalls / drops)
    function tryWrap() {
      if (wrap) return;
      try {
        var T = (typeof tizentvwasm !== 'undefined') && tizentvwasm.SideThreadElementaryMediaTrack;
        if (!T || typeof T.appendPacketSync !== 'function') return;
        var o = T.appendPacketSync, f = function () { if (dropNext) { dropNext = false; sk++; return; } return o.apply(this, arguments); };
        T.appendPacketSync = f;
        wrap = (T.appendPacketSync === f) ? 1 : -1;
      } catch (e) { wrap = -1; }
    }
    bc.onmessage = function (e) { if (e.data === 'hdmi1') skip = true; else if (e.data === 'hdmi0') skip = false; else if (e.data === 'idr') { want = true; forced = false; } };
    function u8of(r) {
      if (!r) return null;
      if (r instanceof Uint8Array) return r;
      if (r instanceof ArrayBuffer) return new Uint8Array(r);
      if (ArrayBuffer.isView(r)) return new Uint8Array(r.buffer, r.byteOffset, r.byteLength);
      if (typeof r === 'object') { for (var k in r) { var v = r[k]; if (v && (v instanceof Uint8Array || ArrayBuffer.isView(v) || v instanceof ArrayBuffer)) return u8of(v); } }
      return null;
    }
    function startCode(u) { return u.length > 5 && u[0] === 0 && u[1] === 0 && (u[2] === 1 || (u[2] === 0 && u[3] === 1)); }
    // returns {key, hdr, hevc}
    function scan(u) {
      var r = { key: false, hdr: false, hevc: false, h264: false }, n = Math.min(u.length - 4, 16384), cnt = 0;
      for (var i = 0; i < n && cnt < 12; i++) if (u[i] === 0 && u[i + 1] === 0 && (u[i + 2] === 1 || (u[i + 2] === 0 && u[i + 3] === 1))) {
        var o = u[i + 2] === 1 ? i + 3 : i + 4, b = u[o]; cnt++;
        if (Object.keys(nalSeen).length < 12) nalSeen[b.toString(16)] = 1;
        var ht = (b >> 1) & 63;
        if ((b & 0x81) === 0 && ht >= 32 && ht <= 34) { r.hevc = true; r.hdr = true; }
        else if ((b & 0x81) === 0 && ht >= 16 && ht <= 21 && u[o + 1] === 1) { r.hevc = true; r.key = true; }
        var t = b & 0x1f;
        if ((b & 0x80) === 0) {
          if (t === 7 || t === 8) { r.h264 = true; r.hdr = true; }
          if (t === 5) { r.h264 = true; r.key = true; }
        }
        i = o;
      }
      return r;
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
            var s = scan(u);
            if (s.hevc) codec = 'hevc'; else if (s.h264 && !codec) codec = 'h264';
            if (s.hdr && !s.key) hdr = u.slice(0);
            if (s.key) keys++;
            if (s.key) {
              sending = true;
              var out = u;
              if (!s.hdr && hdr) { out = new Uint8Array(hdr.length + u.length); out.set(hdr, 0); out.set(u, hdr.length); }
              else out = u.slice(0);
              vpost({ pkt: out, key: true, codec: codec || 'h264' });
            } else if (sending) {
              vpost({ pkt: u.slice(0), key: false, codec: codec || 'h264' });
            }
            dropNext = false;
            if (want && !s.key && !forced) { forced = true; want = false; throw new Error('fawaz: request IDR'); }
            if (skip && !s.key) { tryWrap(); if (wrap === 1) dropNext = true; else throw new Error('fawaz: hdmi skip'); } // TV player gets nothing, HDMI picture stays
          }
        } catch (e) { if (e && /fawaz/.test(e.message)) throw e; }
        var now = Date.now();
        if (now - lastStat > 2000) {
          lastStat = now;
          vpost({ stat: { calls: calls, vids: vids, keys: keys, kinds: kinds + ' ' + codec + ' nal:' + Object.keys(nalSeen).join(','), hooked: hooked.join(',') + ' wrap:' + wrap + ' sk:' + sk } });
        }
        return r;
      };
    });
  } catch (e) {}
})();

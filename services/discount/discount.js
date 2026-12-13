/* Shared helpers for the discount pages: server calls (same style as your billing pages), dates, coupon card image. */
(function () {
  var D = window.DC = {
    api: async function (payload) {
      var c = window.STARC_CONFIG || {}, url = (c.url && c.url.indexOf('PASTE') < 0) ? c.url : '';
      if (!url) { var e0 = new Error('config'); e0.kind = 'config'; throw e0; }
      var r;
      try { r = await fetch(url, { method: 'POST', body: JSON.stringify(Object.assign({}, payload, { token: window.STARC ? STARC.token() : null })) }); }
      catch (e) { var e1 = new Error('offline'); e1.kind = 'offline'; throw e1; }
      var j = null; try { j = await r.json(); } catch (e) {}
      if (!j) { var e2 = new Error('bad'); e2.kind = 'server'; e2.detail = 'unexpected reply'; throw e2; }
      if (j.ok !== true) { var e3 = new Error(j.error || 'bad'); e3.kind = j.error === 'auth' ? 'auth' : 'server'; e3.detail = j.error; e3.coupon = j.coupon; throw e3; }
      return j;
    },
    errText: function (e) {
      if (e.kind === 'config') return 'Server not set up (starc-config.js). · الخادم غير مُعدّ';
      if (e.kind === 'offline') return 'No connection. · لا يوجد اتصال';
      if (e.kind === 'auth') return 'Session ended, log in again. · انتهت الجلسة';
      if (e.detail === 'manager only') return 'Manager only. · للمدير فقط';
      if (e.detail === 'invalid') return 'Check the name, percentage (1-100) and date. · تحقق من الاسم والنسبة والتاريخ';
      if (e.detail === 'not used') return 'This coupon is not used. · القسيمة غير مستخدمة';
      if (e.detail === 'not found') return 'Coupon not found · القسيمة غير موجودة';
      return 'Server error' + (e.detail ? ' (' + e.detail + ')' : '') + '. · خطأ في الخادم';
    },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    pad: function (n) { return String(n).padStart(2, '0'); },
    ymd: function (d) { return d.getFullYear() + '-' + D.pad(d.getMonth() + 1) + '-' + D.pad(d.getDate()); },
    today: function () { return D.ymd(new Date()); },
    addDays: function (n) { var d = new Date(); d.setDate(d.getDate() + n); return D.ymd(d); },
    checkUrl: function (code) { return new URL('check.html?c=' + code, location.href).href; },
    status: { valid: '✔ Valid · صالحة', expired: '✖ Expired · منتهية الصلاحية', used: '⚠ Already used · مستخدمة مسبقاً' },
    DEFAULT_ADDRESS: 'دمشق جرمانا - كورنيش الجناين - مقابل صالة فينوس',
    DEFAULT_LINE: 'قسيمة مقدمة إلى',
    WEBSITE: 'starccafe.com',
    drawCard: function (cv, c, o) {
      o = o || {};
      var W = 1080, H = 1640; cv.width = W; cv.height = H;
      var x = cv.getContext('2d'), F = '"Tajawal","Segoe UI",Tahoma,Arial,sans-serif', B = '#be8c32', K = '#3b2a1c';
      var dir = function (t) { return /[\u0600-\u06FF]/.test(t) ? 'rtl' : 'ltr'; };
      function fit(text, size, weight, maxW) { var s = size; do { x.font = weight + ' ' + s + 'px ' + F; s -= 2; } while (s > 18 && x.measureText(text).width > maxW); }
      x.direction = 'ltr'; x.textAlign = 'center';
      x.fillStyle = '#fcf6e8'; x.fillRect(0, 0, W, H);
      x.strokeStyle = B; x.lineWidth = 10; rr(x, 28, 28, W - 56, H - 56, 64); x.stroke();
      x.strokeStyle = '#e6d3a8'; x.lineWidth = 3; rr(x, 52, 52, W - 104, H - 104, 48); x.stroke();
      x.fillStyle = '#2b2b29'; x.font = 'bold 84px Georgia,serif'; x.fillText('StarC', W / 2, 165);
      x.font = '30px Georgia,serif'; x.letterSpacing = '14px'; x.fillText('CAFE', W / 2 + 7, 215); x.letterSpacing = '0px';
      x.fillStyle = K; x.font = '900 100px ' + F; x.fillText('خصم', W / 2, 345);
      x.font = '700 40px ' + F; x.fillText('DISCOUNT', W / 2, 395);
      x.fillStyle = B; x.font = '900 240px ' + F; x.fillText(c.percent + '%', W / 2, 620);
      x.fillStyle = K; x.font = '800 58px ' + F; x.fillText('على الفاتورة كاملة', W / 2, 705);
      x.font = '600 34px ' + F; x.fillText('on the full bill', W / 2, 752);
      var q = qrcode(0, 'M'); q.addData(D.checkUrl(c.code)); q.make();
      var img = new Image();
      img.onload = function () {
        x.fillStyle = '#fff'; rr(x, W / 2 - 180, 785, 360, 360, 26); x.fill();
        x.imageSmoothingEnabled = false; x.drawImage(img, W / 2 - 160, 805, 320, 320);
        x.strokeStyle = B; x.lineWidth = 4; x.beginPath(); x.moveTo(W / 2 - 150, 1185); x.lineTo(W / 2 + 150, 1185); x.stroke();      // line before the name
        var y = 1235;
        if (o.line) { x.fillStyle = '#7a6650'; x.direction = dir(o.line); fit(o.line, 36, '600', 880); x.fillText(o.line, W / 2, y); y += 62; }
        x.fillStyle = K; x.direction = dir(c.holder); fit(c.holder, 56, '800', 880); x.fillText(c.holder, W / 2, y); y += 56;
        x.fillStyle = K; x.direction = 'ltr'; x.font = '600 34px ' + F; x.fillText('Valid until · صالحة حتى ' + c.validUntil, W / 2, y); y += 52;
        x.fillStyle = B; x.font = 'bold 40px monospace'; x.fillText(c.code, W / 2, y);
        if (o.address) { x.fillStyle = '#7a6650'; x.direction = dir(o.address); fit(o.address, 32, '600', 900); x.fillText(o.address, W / 2, 1492); }
        // website line with a globe symbol, last line under the address
        var site = D.WEBSITE, ic = 34, gap = 12, cy = 1546, r = ic / 2;
        x.direction = 'ltr'; x.textAlign = 'left'; x.font = '600 32px ' + F;
        var sx = (W - (ic + gap + x.measureText(site).width)) / 2, gx = sx + r;
        x.strokeStyle = '#7a6650'; x.fillStyle = '#7a6650'; x.lineWidth = 2.5;
        x.beginPath(); x.arc(gx, cy, r, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.ellipse(gx, cy, r * 0.45, r, 0, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.moveTo(gx - r, cy); x.lineTo(gx + r, cy); x.moveTo(gx, cy - r); x.lineTo(gx, cy + r); x.stroke();
        x.fillText(site, sx + ic + gap, cy + 11);
        x.textAlign = 'center';
      };
      img.src = q.createDataURL(8, 0);
      function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
    }
  };
})();

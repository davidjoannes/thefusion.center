// The Fusion Center — manage a booking (change time or cancel) from the private link in the invite.
(function () {
  var C = window.FC_CONFIG, $ = function (s) { return document.querySelector(s); };
  var L = function () { return document.documentElement.getAttribute('data-lang') === 'th' ? 'th' : 'en'; };
  var T = function (en, th) { return L() === 'th' ? th : en; };
  var DOW = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], th: ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] };
  var MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] };
  var tok = new URLSearchParams(location.search).get('b');
  var bk = null, pick = { date: null, start: null, busy: null }, state = 'loading', msg = null;

  function api(path, body) {
    return fetch(C.apiUrl + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
  }
  function bkkToday() { return new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }) + 'T00:00:00'); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDate(s) { var d = new Date(s + 'T00:00:00'); return DOW[L()][d.getDay()] + ' ' + d.getDate() + ' ' + MON[L()][d.getMonth()]; }
  function nowMs() { return Date.now(); }
  function startMs(date, h) { return new Date(date + 'T' + String(h).padStart(2, '0') + ':00:00+07:00').getTime(); }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }

  function err(title, text) { state = 'error'; msg = [title, text]; render(); }

  function render() {
    show('#mg-loading', state === 'loading');
    show('#mg-error', state === 'error');
    show('#mg-main', state === 'main' || state === 'done');
    if (state === 'error') { $('#mg-err-title').textContent = msg[0](); $('#mg-err-text').textContent = msg[1](); return; }
    if (!bk) return;
    $('#mg-ref').textContent = T('Booking ', 'หมายเลขการจอง ') + bk.ref;
    $('#mg-room').textContent = L() === 'th' ? bk.roomTh : bk.roomName;
    $('#mg-when').textContent = fmtDate(bk.date) + ' · ' + bk.start + ':00–' + (bk.start + bk.hours) + ':00';
    $('#mg-name').textContent = bk.name;
    var lockedNote = $('#mg-locked');
    lockedNote.hidden = !bk.locked || state === 'done';
    lockedNote.textContent = T('Your booking starts in less than ' + bk.lockHours + ' hours, so it can’t be changed online. Please call +66 92 409 2704.',
                               'เหลือเวลาน้อยกว่า ' + bk.lockHours + ' ชั่วโมงก่อนเริ่ม จึงเปลี่ยนออนไลน์ไม่ได้ กรุณาโทร +66 92 409 2704');
    show('#mg-actions', !bk.locked && state === 'main');
    var m = $('#mg-msg'); m.hidden = !msg || state !== 'done' && !msg.inline; if (msg && msg.text) m.textContent = msg.text();
    if (!$('#mg-pick').hidden) renderPick();
  }

  function renderPick() {
    var dl = $('#mg-days'); dl.innerHTML = '';
    var today = bkkToday();
    for (var i = 0; i < C.daysAhead; i++) {
      var d = new Date(today); d.setDate(today.getDate() + i);
      var key = iso(d), closed = C.closedDays.indexOf(d.getDay()) !== -1 || startMs(key, C.close - bk.hours) - nowMs() < bk.lockHours * 3600000;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'day';
      b.innerHTML = '<small>' + DOW[L()][d.getDay()] + '</small><b>' + d.getDate() + '</b><small>' + MON[L()][d.getMonth()] + '</small>';
      b.setAttribute('aria-pressed', pick.date === key ? 'true' : 'false'); b.disabled = closed;
      (function (key) { b.addEventListener('click', function () { pick.date = key; pick.start = null; pick.busy = null; renderPick(); loadBusy(); }); })(key);
      dl.appendChild(b);
    }
    $('#mg-len').textContent = T('Same length as before: ' + (bk.hours === 8 ? 'full day' : bk.hours + (bk.hours === 1 ? ' hour' : ' hours')) + '.',
                                 'ระยะเวลาเท่าเดิม: ' + (bk.hours === 8 ? 'ทั้งวัน' : bk.hours + ' ชั่วโมง'));
    var sl = $('#mg-slots'); sl.innerHTML = '';
    var note = $('#mg-slot-note');
    note.textContent = !pick.date ? T('Choose a day first.', 'เลือกวันก่อน') : pick.busy === null ? T('Checking open times…', 'กำลังตรวจสอบเวลาว่าง…') : pick.busy === 'error' ? T('Could not load times. Please try again.', 'โหลดเวลาไม่สำเร็จ กรุณาลองใหม่') : '';
    if (pick.date && Array.isArray(pick.busy)) {
      var any = false;
      for (var h = C.open; h + bk.hours <= C.close; h++) {
        var taken = pick.busy.some(function (x) { return h < x.end && h + bk.hours > x.start; }) || startMs(pick.date, h) - nowMs() < bk.lockHours * 3600000;
        var same = pick.date === bk.date && h === bk.start;
        var s = document.createElement('button'); s.type = 'button'; s.className = 'slot';
        s.textContent = h + ':00–' + (h + bk.hours) + ':00'; s.disabled = taken || same;
        s.setAttribute('aria-pressed', pick.start === h ? 'true' : 'false');
        if (!taken && !same) any = true;
        (function (h) { s.addEventListener('click', function () { pick.start = h; renderPick(); }); })(h);
        sl.appendChild(s);
      }
      if (!any) note.textContent = T('No open times that day. Try another day.', 'วันนั้นไม่มีเวลาว่าง ลองวันอื่น');
    }
    $('#mg-save').disabled = pick.start === null;
  }

  function loadBusy() {
    var want = pick.date;
    fetch(C.apiUrl + '/availability?room=' + bk.room + '&date=' + want)
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (j) {
        if (pick.date !== want) return;
        var busy = j.busy || [];
        if (want === bk.date) busy = busy.reduce(function (out, x) {
          if (x.start < bk.start) out.push({ start: x.start, end: Math.min(x.end, bk.start) });
          if (x.end > bk.start + bk.hours) out.push({ start: Math.max(x.start, bk.start + bk.hours), end: x.end });
          return out;
        }, []);
        pick.busy = busy; renderPick();
      })
      .catch(function () { if (pick.date === want) { pick.busy = 'error'; renderPick(); } });
  }

  function done(textFn) { state = 'done'; msg = { text: textFn }; show('#mg-pick', false); show('#mg-confirm-cancel', false); render(); window.scrollTo(0, 0); }

  $('#mg-change').addEventListener('click', function () { show('#mg-confirm-cancel', false); show('#mg-pick', true); renderPick(); $('#mg-pick').scrollIntoView({ behavior: 'smooth' }); });
  $('#mg-pick-close').addEventListener('click', function () { show('#mg-pick', false); });
  $('#mg-cancel').addEventListener('click', function () { show('#mg-pick', false); show('#mg-confirm-cancel', true); $('#mg-confirm-cancel').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  $('#mg-cancel-no').addEventListener('click', function () { show('#mg-confirm-cancel', false); });
  $('#mg-cancel-yes').addEventListener('click', function () {
    var b = this; b.disabled = true;
    api('/cancel', { b: tok }).then(function (x) {
      b.disabled = false;
      if (x.ok) { bk.cancelled = true; $('#mg-when').style.textDecoration = 'line-through'; return done(function () { return T('Your booking is cancelled. A cancellation email is on its way, and the time is free for others.', 'ยกเลิกการจองแล้ว เราส่งอีเมลยืนยันการยกเลิกให้คุณ และเวลานี้ว่างให้ผู้อื่นแล้ว'); }); }
      if (x.j.error === 'locked') { bk.locked = true; return render(); }
      alertBox();
    }).catch(function () { b.disabled = false; alertBox(); });
  });
  $('#mg-save').addEventListener('click', function () {
    var b = this; b.disabled = true;
    api('/reschedule', { b: tok, date: pick.date, start: pick.start }).then(function (x) {
      if (x.ok) { bk.date = x.j.date; bk.start = x.j.start; return done(function () { return T('Done. Your booking is moved, and an updated calendar invite is on its way.', 'เรียบร้อย เลื่อนการจองแล้ว เราส่งคำเชิญในปฏิทินฉบับใหม่ให้คุณแล้ว'); }); }
      b.disabled = false;
      if (x.j.error === 'taken') { pick.start = null; pick.busy = null; renderPick(); loadBusy(); $('#mg-slot-note').textContent = T('Sorry, that time was just taken. Please pick another.', 'ขออภัย เวลานี้เพิ่งมีคนจอง กรุณาเลือกเวลาอื่น'); return; }
      if (x.j.error === 'locked') { bk.locked = true; show('#mg-pick', false); return render(); }
      alertBox();
    }).catch(function () { b.disabled = false; alertBox(); });
  });
  function alertBox() { var m = $('#mg-msg'); m.hidden = false; m.textContent = T('Something went wrong. Please try again, or call +66 92 409 2704.', 'เกิดข้อผิดพลาด กรุณาลองใหม่ หรือโทร +66 92 409 2704'); }

  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang'] });

  if (!tok) return err(function () { return T('Booking link missing', 'ไม่พบลิงก์การจอง'); }, function () { return T('Open this page from the link in your booking invite email.', 'เปิดหน้านี้จากลิงก์ในอีเมลคำเชิญการจองของคุณ'); });
  api('/booking?b=' + encodeURIComponent(tok)).then(function (x) {
    if (x.ok) { bk = x.j; state = 'main'; return render(); }
    if (x.status === 410) return err(function () { return T('This booking was cancelled', 'การจองนี้ถูกยกเลิกแล้ว'); }, function () { return T('It is no longer on our calendar. You are welcome to book again.', 'ไม่มีอยู่ในปฏิทินแล้ว ยินดีให้จองใหม่ได้เลย'); });
    err(function () { return T('We couldn’t find that booking', 'ไม่พบการจองนี้'); }, function () { return T('Check that you opened the full link from your invite email, or contact us.', 'ตรวจสอบว่าเปิดลิงก์เต็มจากอีเมลคำเชิญ หรือติดต่อเรา'); });
  }).catch(function () { err(function () { return T('Couldn’t load your booking', 'โหลดการจองไม่สำเร็จ'); }, function () { return T('Please check your connection and try again, or call +66 92 409 2704.', 'กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่ หรือโทร +66 92 409 2704'); }); });
})();

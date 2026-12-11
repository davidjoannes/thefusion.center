// The Fusion Center — booking flow. Talks to the booking server (worker/) for open times and bookings.
(function () {
  var C = window.FC_CONFIG, $ = function (s) { return document.querySelector(s); };
  var L = function () { return window.fcLang ? window.fcLang() : 'en'; };
  var tx = function (o) { return o[L()] || o.en; };
  var DOW = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], th: ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] };
  var MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
              th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] };

  var st = { step: 1, room: null, date: null, hours: null, start: null, busy: null, loading: false };

  // Dates are handled as Chiang Mai local dates (YYYY-MM-DD), whatever the visitor's own time zone.
  function bkkToday() {
    var s = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    return new Date(s + 'T00:00:00');
  }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function bkkHourNow() { return parseInt(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }), 10); }
  function fmtDate(isoStr) {
    var d = new Date(isoStr + 'T00:00:00');
    return DOW[L()][d.getDay()] + ' ' + d.getDate() + ' ' + MON[L()][d.getMonth()];
  }
  function hh(h) { return h + ':00'; }
  function room() { return C.rooms.filter(function (r) { return r.id === st.room; })[0] || null; }
  function durLabel(h) {
    if (h === 8) return L() === 'th' ? 'ทั้งวัน (8 ชม.)' : 'Full day (8 hrs)';
    return L() === 'th' ? h + ' ชั่วโมง' : h + (h === 1 ? ' hour' : ' hours');
  }
  function btn(cls, html, pressed, disabled, onClick) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.innerHTML = html;
    if (pressed !== null) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (disabled) b.disabled = true;
    b.addEventListener('click', onClick);
    return b;
  }

  function loadBusy() {
    var r = room();
    if (!r || !st.date) return;
    st.busy = null; st.loading = true; render();
    var want = st.room + st.date;
    fetch(C.apiUrl + '/availability?room=' + st.room + '&date=' + st.date)
      .then(function (res) { if (!res.ok) throw new Error(); return res.json(); })
      .then(function (data) { if (want === st.room + st.date) { st.busy = data.busy || []; st.loading = false; render(); } })
      .catch(function () { if (want === st.room + st.date) { st.busy = 'error'; st.loading = false; render(); } });
  }

  function slotTaken(start, hours) {
    for (var i = 0; i < st.busy.length; i++) {
      var b = st.busy[i];
      if (start < b.end && start + hours > b.start) return true;
    }
    return false;
  }

  function render() {
    var r = room();
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = +p.dataset.panel !== st.step; });
    document.querySelectorAll('#steps li').forEach(function (li) {
      var n = +li.dataset.step;
      li.className = n === st.step ? 'current' : n < st.step ? 'done' : '';
      if (n === st.step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });

    // step 1: rooms
    var rl = $('#room-list'); rl.innerHTML = '';
    C.rooms.forEach(function (x) {
      rl.appendChild(btn('choice', '<span class="c-name">' + tx(x.name) + '</span><span style="font-weight:600">' + tx(x.cap) + '</span><span style="font-size:15px">' + tx(x.desc) + '</span><span style="font-weight:700;margin-top:6px">' + tx(x.from) + '</span>',
        st.room === x.id, false, function () { st.room = x.id; st.hours = null; st.start = null; st.step = 2; render(); if (st.date) loadBusy(); }));
    });

    // step 2: days
    var dl = $('#day-list'); dl.innerHTML = '';
    var today = bkkToday();
    for (var i = 0; i < C.daysAhead; i++) {
      (function (i) {
        var d = new Date(today); d.setDate(today.getDate() + i);
        var key = iso(d), closed = C.closedDays.indexOf(d.getDay()) !== -1;
        if (i === 0 && bkkHourNow() >= C.close - 1) closed = true;
        var b = btn('day', '<small>' + DOW[L()][d.getDay()] + '</small><b>' + d.getDate() + '</b><small>' + MON[L()][d.getMonth()] + '</small>',
          st.date === key, closed, function () { st.date = key; st.start = null; render(); loadBusy(); });
        b.setAttribute('aria-label', fmtDate(key) + (closed ? (L() === 'th' ? ' ปิด' : ', closed') : ''));
        dl.appendChild(b);
      })(i);
    }
    $('#closed-note').textContent = L() === 'th' ? 'ปิดวันอาทิตย์' : 'Closed Sundays.';

    // durations
    var ul = $('#dur-list'); ul.innerHTML = '';
    if (r) r.hours.forEach(function (h) {
      ul.appendChild(btn('pill', durLabel(h) + ' · ' + window.FC_PRICE(r, h).toLocaleString() + '฿', st.hours === h, false,
        function () { st.hours = h; st.start = null; render(); }));
    });

    // start times
    var sl = $('#slot-list'), note = $('#slot-note'); sl.innerHTML = '';
    if (!r || !st.date || !st.hours) {
      note.textContent = L() === 'th' ? 'เลือกวันและระยะเวลาเพื่อดูเวลาที่ว่าง' : 'Pick a day and length to see open times.';
    } else if (st.loading) {
      note.textContent = L() === 'th' ? 'กำลังโหลดเวลาที่ว่าง…' : 'Loading open times…';
    } else if (st.busy === 'error') {
      note.textContent = L() === 'th' ? 'โหลดเวลาที่ว่างไม่ได้ กรุณาลองใหม่ หรือโทร +66 92 409 2704' : 'We could not load open times. Please try again, or call +66 92 409 2704.';
    } else {
      var isToday = st.date === iso(today), nowH = bkkHourNow(), any = false;
      for (var h = C.open; h + st.hours <= C.close; h++) {
        (function (h) {
          var taken = slotTaken(h, st.hours) || (isToday && h <= nowH);
          if (!taken) any = true;
          sl.appendChild(btn('slot', hh(h), st.start === h, taken, function () { st.start = h; render(); }));
        })(h);
      }
      note.textContent = any
        ? (L() === 'th' ? 'เวลาที่เป็นสีเทาไม่ว่าง' : 'Greyed-out times are already booked.')
        : (L() === 'th' ? 'วันนี้ไม่มีเวลาว่างสำหรับระยะเวลานี้ ลองวันอื่นหรือระยะเวลาสั้นลง' : 'No open times for this length. Try another day or a shorter booking.');
    }
    $('#to-details').disabled = !(st.date && st.hours && st.start !== null);

    // summary
    $('#s-room').textContent = r ? tx(r.name) : '—';
    $('#s-date').textContent = st.date ? fmtDate(st.date) : '—';
    $('#s-time').textContent = st.start !== null && st.hours ? hh(st.start) + '–' + hh(st.start + st.hours) : '—';
    $('#s-total').textContent = r && st.hours ? window.FC_PRICE(r, st.hours).toLocaleString() + '฿' : '—';

    // confirmation (rebuilt so the language toggle works here too)
    if (st.step === 4 && st.conf && r) {
      var c = st.conf;
      $('#conf-ref').textContent = (L() === 'th' ? 'หมายเลขการจอง ' : 'Booking ') + c.ref;
      $('#conf-title').textContent = L() === 'th' ? 'จองเรียบร้อยแล้ว คุณ' + c.first : 'You are booked, ' + c.first + '.';
      $('#conf-text').textContent = tx(r.name) + ' · ' + fmtDate(st.date) + ' · ' + hh(st.start) + '–' + hh(st.start + st.hours) + ' · ' +
        window.FC_PRICE(r, st.hours).toLocaleString() + '฿. ' +
        (L() === 'th' ? 'เราส่งคำเชิญในปฏิทินไปที่ ' + c.email + ' แล้ว ชำระเงินที่เคาน์เตอร์เมื่อมาถึง เปลี่ยนหรือยกเลิกได้จากลิงก์ในคำเชิญ'
                      : 'A calendar invite is on its way to ' + c.email + '. Pay at the counter when you arrive. To change or cancel, use the link in your invite.');
    }
  }

  document.querySelectorAll('[data-back]').forEach(function (b) {
    b.addEventListener('click', function () { st.step = Math.max(1, st.step - 1); render(); window.scrollTo(0, 0); });
  });
  $('#to-details').addEventListener('click', function () { st.step = 3; render(); window.scrollTo(0, 0); });
  $('#book-another').addEventListener('click', function () {
    st = { step: 1, room: null, date: null, hours: null, start: null, busy: null, loading: false };
    $('#details-form').reset(); render(); window.scrollTo(0, 0);
  });

  $('#details-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = $('#book-error'), btnC = $('#confirm-btn');
    err.hidden = true; f.classList.add('loading'); btnC.disabled = true;
    var body = {
      room: st.room, date: st.date, start: st.start, hours: st.hours, lang: L(),
      name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(),
      guests: +f.guests.value, notes: f.notes.value.trim(), website: f.website.value
    };
    fetch(C.apiUrl + '/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
      .then(function (x) {
        f.classList.remove('loading'); btnC.disabled = false;
        if (!x.ok) {
          err.textContent = x.j.error === 'taken'
            ? (L() === 'th' ? 'ขออภัย มีคนจองเวลานี้ไปแล้ว กรุณาเลือกเวลาอื่น' : 'Sorry, someone just booked that time. Please pick another.')
            : (L() === 'th' ? 'จองไม่สำเร็จ กรุณาลองใหม่ หรือโทร +66 92 409 2704' : 'Something went wrong. Please try again, or call +66 92 409 2704.');
          err.hidden = false;
          if (x.j.error === 'taken') { st.start = null; st.step = 2; render(); loadBusy(); }
          return;
        }
        st.conf = { ref: x.j.ref, first: body.name.split(' ')[0], email: body.email };
        var ml = $('#conf-manage'); if (ml && x.j.manage) { ml.href = x.j.manage.replace('https://thefusion.center', ''); ml.hidden = false; }
        st.step = 4; render(); window.scrollTo(0, 0);
      })
      .catch(function () {
        f.classList.remove('loading'); btnC.disabled = false;
        err.textContent = L() === 'th' ? 'เชื่อมต่อไม่ได้ กรุณาลองใหม่ หรือโทร +66 92 409 2704' : 'We could not reach the booking system. Please try again, or call +66 92 409 2704.';
        err.hidden = false;
      });
  });

  // ?room=glass from the Spaces page skips step 1
  var q = new URLSearchParams(location.search).get('room');
  if (q && C.rooms.some(function (r) { return r.id === q; })) { st.room = q; st.step = 2; }
  document.addEventListener('fc:lang', render);
  render();
})();

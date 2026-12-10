// The Fusion Center — contact form. Sends to the booking server, which saves it to HubSpot.
(function () {
  var f = document.getElementById('contact-form'), out = document.getElementById('contact-status');
  var th = function () { return window.fcLang && window.fcLang() === 'th'; };
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var b = f.querySelector('button[type=submit]'); b.disabled = true; out.textContent = '';
    fetch(window.FC_CONFIG.apiUrl + '/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name.value, email: f.email.value, phone: f.phone.value, message: f.message.value, website: f.website.value, lang: th() ? 'th' : 'en' })
    }).then(function (r) {
      b.disabled = false;
      if (!r.ok) throw new Error();
      f.reset();
      out.textContent = th() ? 'ส่งแล้ว ขอบคุณ! เราจะติดต่อกลับเร็ว ๆ นี้' : 'Sent. Thank you! We will get back to you soon.';
    }).catch(function () {
      b.disabled = false;
      out.textContent = th() ? 'ส่งไม่สำเร็จ กรุณาโทร +66 92 409 2704' : 'That did not go through. Please call +66 92 409 2704.';
    });
  });
})();

// The Fusion Center booking server (Cloudflare Worker)
//   GET  /availability?room=glass&date=2026-12-11  -> { busy: [{ start: 13, end: 16 }] }  (hours, Chiang Mai time)
//   POST /book     -> checks the slot, adds it to the room's Google Calendar (guest gets an invite), saves the contact in HubSpot
//   GET  /booking?b=TOKEN, POST /cancel, POST /reschedule -> the guest's own booking (private link in the invite)
//   POST /contact  -> saves a contact-form message in HubSpot and emails it to STAFF_EMAIL (Gmail)
//
// Secrets (set with `npx wrangler secret put NAME`): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, HUBSPOT_TOKEN
// Settings (wrangler.toml [vars]): CAL_GLASS, CAL_GAME, CAL_HALL, STAFF_EMAIL, ALLOWED_ORIGINS

const TZ_OFFSET = '+07:00';
const OPEN = 9, CLOSE = 20, CLOSED_DAYS = [0], DAYS_AHEAD = 30; // keep in sync with assets/config.js

const ROOMS = {
  glass: { name: 'Glass Room', th: 'ห้องกระจก', cal: 'CAL_GLASS', hours: [1, 2, 3, 4, 8], price: h => (h === 8 ? 1200 : h * 175) },
  game: { name: 'Game Room', th: 'ห้องเกม', cal: 'CAL_GAME', hours: [3, 4, 5, 6, 8], price: h => (h === 8 ? 4500 : 1500 + (h - 3) * 500) },
  cafe: { name: 'Red Panda Café', th: 'เรดแพนด้าคาเฟ่', cal: 'CAL_HALL', hours: [3, 4, 5, 6, 8], price: h => (h === 8 ? 4500 : 1500 + (h - 3) * 500) },
};

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);

    try {
      const m = await manageRoutes(req, url, env, json); if (m) return m;
      if (req.method === 'GET' && url.pathname === '/availability') {
        const room = ROOMS[url.searchParams.get('room')];
        const date = url.searchParams.get('date');
        if (!room || !validDate(date)) return json({ error: 'bad_request' }, 400);
        const token = await googleToken(env);
        return json({ busy: await busyHours(token, env[room.cal], date) });
      }

      if (req.method === 'POST' && url.pathname === '/book') {
        const b = await req.json();
        if (b.website) return json({ ok: true, ref: 'FC-0000' }); // honeypot: bots fill the hidden field
        const room = ROOMS[b.room];
        const hours = Number(b.hours), start = Number(b.start);
        const name = clean(b.name, 120), email = clean(b.email, 200), phone = clean(b.phone, 60);
        const notes = clean(b.notes, 1000), guests = Math.max(1, Math.min(200, Number(b.guests) || 1));
        if (!room || !validDate(b.date) || !room.hours.includes(hours) || !Number.isInteger(start) ||
            start < OPEN || start + hours > CLOSE || !name || !phone || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          return json({ error: 'bad_request' }, 400);
        }
        if (b.date === todayBkk() && start <= nowHourBkk()) return json({ error: 'taken' }, 409);

        const token = await googleToken(env);
        const calId = env[room.cal];
        const busy = await busyHours(token, calId, b.date);
        if (busy.some(x => start < x.end && start + hours > x.start)) return json({ error: 'taken' }, 409);

        const ref = 'FC-' + Math.random().toString(36).slice(2, 7).toUpperCase();
        const mlink = await manageLink(env, b.room, ref);
        const price = room.price(hours);
        const pad = n => String(n).padStart(2, '0');
        const details = [
          `Booking ${ref}`,
          `${room.name} · ${b.date} · ${start}:00–${start + hours}:00 (${hours === 8 ? 'full day' : hours + ' hrs'})`,
          `Total: ${price.toLocaleString()}฿, pay at the Red Panda counter`,
          `Name: ${name}`, `Phone/LINE: ${phone}`, `Email: ${email}`, `People: ${guests}`,
          notes ? `Notes: ${notes}` : '',
          '', 'Manage or cancel: ' + mlink,
          'Need more time on the day? Ask Red Panda staff before your booking ends.',
          'The Fusion Center · Huay Kaew Road, Chiang Mai · +66 92 409 2704',
        ].filter(Boolean).join('\n');

        const attendees = [{ email, displayName: name }];
        if (env.STAFF_EMAIL) attendees.push({ email: env.STAFF_EMAIL });
        const ev = await gfetch(token, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?sendUpdates=all`, {
          method: 'POST',
          body: JSON.stringify({
            summary: `${room.name}: ${name} (${guests})`,
            location: 'The Fusion Center, Huay Kaew Road, Chiang Mai',
            description: details,
            start: { dateTime: `${b.date}T${pad(start)}:00:00${TZ_OFFSET}`, timeZone: 'Asia/Bangkok' },
            end: { dateTime: `${b.date}T${pad(start + hours)}:00:00${TZ_OFFSET}`, timeZone: 'Asia/Bangkok' },
            attendees,
            guestsCanModify: false,
            extendedProperties: { private: { ref, phone, price: String(price) } },
          }),
        });

        // HubSpot is a bonus: a HubSpot problem never cancels a booking that is already on the calendar.
        try { await saveToHubSpot(env, { name, email, phone, tag: 'Room booking', note: details.replace(/\n/g, '<br>') }); }
        catch (e) { console.log('HubSpot error', e.message); }

        return json({ ok: true, ref, eventId: ev.id, manage: mlink });
      }

      if (req.method === 'POST' && url.pathname === '/contact') {
        const b = await req.json();
        if (b.website) return json({ ok: true });
        const name = clean(b.name, 120), email = clean(b.email, 200), phone = clean(b.phone, 60), message = clean(b.message, 3000);
        if (!name || !message || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'bad_request' }, 400);
        let saved = false, mailed = false;
        try { await saveToHubSpot(env, { name, email, phone, tag: 'Website message', note: `<b>Fusion Center website message</b><br>${esc(message).replace(/\n/g, '<br>')}` }); saved = true; }
        catch (e) { console.log('HubSpot error', e.message); }
        try {
          if (env.STAFF_EMAIL) {
            const token = await googleToken(env);
            await sendMail(token, {
              to: env.STAFF_EMAIL, replyTo: `${name.replace(/[<>"\r\n]/g, '')} <${email}>`,
              subject: `Website message from ${name}`,
              text: `New message from thefusion.center\n\nName: ${name}\nEmail: ${email}\nPhone/LINE: ${phone || '-'}\n\n${message}\n\n---\nReply to this email to answer ${name} directly. Also saved in HubSpot (tag: Website message).`,
            });
            mailed = true;
          }
        } catch (e) { console.log('Mail error', e.message); }
        if (!saved && !mailed) return json({ error: 'server' }, 500);
        return json({ ok: true });
      }

      return json({ error: 'not_found' }, 404);
    } catch (e) {
      console.log('Error', e.message);
      return json({ error: 'server' }, 500);
    }
  },
};

// ---------- helpers ----------
function clean(v, max) { return String(v || '').trim().slice(0, max); }
function esc(s) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function todayBkk() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); }
function nowHourBkk() { return parseInt(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }), 10); }
function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return false;
  const day = new Date(d + 'T00:00:00Z'), today = new Date(todayBkk() + 'T00:00:00Z');
  const diff = (day - today) / 86400000;
  return diff >= 0 && diff < DAYS_AHEAD && !CLOSED_DAYS.includes(day.getUTCDay());
}

function t(v) { return String(v || '').trim(); }

async function googleToken(env) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: t(env.GOOGLE_CLIENT_ID), client_secret: t(env.GOOGLE_CLIENT_SECRET),
      refresh_token: t(env.GOOGLE_REFRESH_TOKEN), grant_type: 'refresh_token',
    }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Google sign-in failed: ' + (j.error || r.status));
  return j.access_token;
}

async function gfetch(token, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
  const j = await r.json();
  if (!r.ok) throw new Error('Google API ' + r.status + ': ' + JSON.stringify(j.error || j));
  return j;
}

// Busy blocks on one Chiang Mai day, rounded out to whole hours.
async function busyHours(token, calId, date) {
  const j = await gfetch(token, 'https://www.googleapis.com/calendar/v3/freeBusy', {
    method: 'POST',
    body: JSON.stringify({
      timeMin: `${date}T00:00:00${TZ_OFFSET}`, timeMax: `${date}T23:59:59${TZ_OFFSET}`,
      timeZone: 'Asia/Bangkok', items: [{ id: calId }],
    }),
  });
  const cal = j.calendars[calId];
  if (cal.errors) throw new Error('Calendar not found or not shared: ' + calId);
  const dayStart = new Date(`${date}T00:00:00${TZ_OFFSET}`).getTime();
  return cal.busy.map(x => ({
    start: Math.max(0, Math.floor((new Date(x.start) - dayStart) / 3600000)),
    end: Math.min(24, Math.ceil((new Date(x.end) - dayStart) / 3600000)),
  }));
}

async function hs(env, path, body, method = 'POST') {
  const r = await fetch('https://api.hubapi.com' + path, {
    method,
    headers: { Authorization: 'Bearer ' + env.HUBSPOT_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('HubSpot ' + r.status + ': ' + (j.message || ''));
  return j;
}

// Send a plain-text email from the connected Gmail account (needs the gmail.send scope).
async function sendMail(token, { to, replyTo, subject, text }) {
  const b64 = str => btoa(unescape(encodeURIComponent(str)));
  const raw = [
    `To: ${to}`, `Reply-To: ${replyTo}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    b64(text).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: b64raw(raw) }),
  });
  if (!r.ok) throw new Error('gmail ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
function b64raw(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

// Find the contact by email (or create one as a NON-marketing contact), then attach a note.
// Existing contacts keep their name and marketing status; only an empty phone gets filled.
async function saveToHubSpot(env, { name, email, phone, tag, note }) {
  if (!env.HUBSPOT_TOKEN) return;
  const found = await hs(env, '/crm/v3/objects/contacts/search', {
    filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
    properties: ['phone', 'red_panda_contact'], limit: 1,
  });
  let contactId;
  if (found.results && found.results.length) {
    contactId = found.results[0].id;
    const p = found.results[0].properties;
    const tags = (p.red_panda_contact || '').split(';').filter(Boolean);
    const upd = {};
    if (!tags.includes(tag)) upd.red_panda_contact = tags.concat(tag).join(';');
    if (phone && !p.phone) upd.phone = phone;
    if (Object.keys(upd).length) await hs(env, '/crm/v3/objects/contacts/' + contactId, { properties: upd }, 'PATCH');
  } else {
    const [firstname, ...rest] = name.split(' ');
    const props = { email, firstname, lastname: rest.join(' '), hs_marketable_status: 'false', red_panda_contact: tag };
    if (phone) props.phone = phone;
    contactId = (await hs(env, '/crm/v3/objects/contacts', { properties: props })).id;
  }
  await hs(env, '/crm/v3/objects/notes', {
    properties: { hs_timestamp: new Date().toISOString(), hs_note_body: note },
    associations: [{ to: { id: contactId }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 202 }] }],
  });
}

// ---------- guest self-service (cancel / reschedule) ----------
// Each booking gets a private link: thefusion.center/manage?b=room.REF.signature  (no login, nothing stored)
const LOCK_HOURS = 2; // no changes within 2 hours of the start
async function sig(env, msg) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('manage:' + t(env.MANAGE_SECRET || env.GOOGLE_CLIENT_SECRET)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); const b = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg))); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22); }
async function manageLink(env, roomKey, ref) { return 'https://thefusion.center/manage?b=' + roomKey + '.' + ref + '.' + (await sig(env, roomKey + '.' + ref)); }
async function readToken(env, tok) { const [roomKey, ref, s] = String(tok || '').split('.'); if (!ROOMS[roomKey] || !/^FC-[A-Z0-9]{5}$/.test(ref || '') || s !== (await sig(env, roomKey + '.' + ref))) return null; return { roomKey, room: ROOMS[roomKey], ref }; }
async function findEvent(token, calId, ref) { const j = await gfetch(token, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?privateExtendedProperty=${encodeURIComponent('ref=' + ref)}&singleEvents=true&maxResults=5`); return (j.items || []).find(e => e.status !== 'cancelled') || null; }
function evInfo(ev) { const s = new Date(ev.start.dateTime), e = new Date(ev.end.dateTime); const bk = d => new Date(d.getTime() + 7 * 3600000); return { date: bk(s).toISOString().slice(0, 10), start: bk(s).getUTCHours(), hours: Math.round((e - s) / 3600000), startMs: s.getTime() }; }
async function manageRoutes(req, url, env, json) {
  const paths = ['/booking', '/cancel', '/reschedule']; if (!paths.includes(url.pathname)) return null;
  const b = req.method === 'POST' ? await req.json() : { b: url.searchParams.get('b') };
  const tk = await readToken(env, b.b); if (!tk) return json({ error: 'not_found' }, 404);
  const token = await googleToken(env), calId = env[tk.room.cal];
  const ev = await findEvent(token, calId, tk.ref); if (!ev) return json({ error: 'gone' }, 410);
  const info = evInfo(ev), locked = info.startMs - Date.now() < LOCK_HOURS * 3600000;
  const guest = (ev.attendees || []).find(a => a.email !== env.STAFF_EMAIL) || {};
  const name = guest.displayName || ''; const room = tk.room.name;
  if (req.method === 'GET' && url.pathname === '/booking') return json({ ref: tk.ref, room: tk.roomKey, roomName: room, roomTh: tk.room.th, date: info.date, start: info.start, hours: info.hours, name, locked, lockHours: LOCK_HOURS, roomHours: tk.room.hours });
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (locked) return json({ error: 'locked' }, 409);
  const when = (d, st, h) => `${d} · ${st}:00–${st + h}:00`;
  const tell = async (subject, text) => { try { if (env.STAFF_EMAIL) await sendMail(token, { to: env.STAFF_EMAIL, replyTo: guest.email || env.STAFF_EMAIL, subject, text }); } catch (e) { console.log('Mail error', e.message); } try { if (guest.email) await saveToHubSpot(env, { name: name || guest.email, email: guest.email, phone: '', tag: 'Room booking', note: text.replace(/\n/g, '<br>') }); } catch (e) { console.log('HubSpot error', e.message); } };
  if (url.pathname === '/cancel') {
    await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${ev.id}?sendUpdates=all`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    await tell(`Cancelled: ${tk.ref} ${room} ${info.date}`, `Booking ${tk.ref} was cancelled by the guest on the website.\n\n${room} · ${when(info.date, info.start, info.hours)}\nName: ${name}\nEmail: ${guest.email || '-'}\n\nThe time is free again on the calendar.`);
    return json({ ok: true });
  }
  const start = Number(b.start), date = b.date, hours = tk.room.hours.includes(Number(b.hours)) ? Number(b.hours) : info.hours;
  if (!validDate(date) || !Number.isInteger(start) || start < OPEN || start + hours > CLOSE) return json({ error: 'bad_request' }, 400);
  if (new Date(`${date}T${String(start).padStart(2, '0')}:00:00${TZ_OFFSET}`).getTime() - Date.now() < LOCK_HOURS * 3600000) return json({ error: 'taken' }, 409);
  let busy = await busyHours(token, calId, date);
  if (date === info.date) busy = busy.flatMap(x => { const out = []; if (x.start < info.start) out.push({ start: x.start, end: Math.min(x.end, info.start) }); if (x.end > info.start + info.hours) out.push({ start: Math.max(x.start, info.start + info.hours), end: x.end }); return out; });
  if (busy.some(x => start < x.end && start + hours > x.start)) return json({ error: 'taken' }, 409);
  const pad = n => String(n).padStart(2, '0'); const price = tk.room.price(hours);
  const desc = String(ev.description || '').split('\n').map(l => l.startsWith(room + ' · ') ? `${room} · ${date} · ${start}:00–${start + hours}:00 (${hours === 8 ? 'full day' : hours + ' hrs'})` : l.startsWith('Total: ') ? `Total: ${price.toLocaleString()}฿, pay at the Red Panda counter` : l).join('\n');
  await gfetch(token, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${ev.id}?sendUpdates=all`, { method: 'PATCH', body: JSON.stringify({ description: desc, start: { dateTime: `${date}T${pad(start)}:00:00${TZ_OFFSET}`, timeZone: 'Asia/Bangkok' }, end: { dateTime: `${date}T${pad(start + hours)}:00:00${TZ_OFFSET}`, timeZone: 'Asia/Bangkok' }, extendedProperties: { private: { ...((ev.extendedProperties || {}).private || {}), price: String(price) } } }) });
  await tell(`Changed: ${tk.ref} ${room} → ${date} ${start}:00`, `Booking ${tk.ref} was moved by the guest on the website.\n\nWas: ${room} · ${when(info.date, info.start, info.hours)}\nNow: ${room} · ${when(date, start, hours)}\nName: ${name}\nEmail: ${guest.email || '-'}`);
  return json({ ok: true, date, start, hours });
}

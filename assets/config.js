// The Fusion Center — booking settings. Edit prices, hours, and rooms here.
window.FC_CONFIG = {
  // URL of the booking server (Cloudflare Worker). See README.md, step 4.
  apiUrl: 'https://fusion-booking.davidjoannes.workers.dev',

  open: 9,          // first start time (24h clock)
  close: 20,        // everything must end by this hour (8:00 PM)
  closedDays: [0],  // 0 = Sunday, 1 = Monday ... 6 = Saturday
  daysAhead: 30,    // how far ahead people can book

  // Keep these in sync with ROOMS in worker/src/index.js (the server re-checks prices).
  rooms: [
    { id: 'glass', name: { en: 'Glass Room', th: 'ห้องกระจก' },
      cap: { en: '1–12 people', th: '1–12 คน' },
      desc: { en: 'Quiet conference room above the café.', th: 'ห้องประชุมเงียบสงบเหนือคาเฟ่' },
      from: { en: '175฿ / hour', th: '175฿ / ชั่วโมง' },
      hours: [1, 2, 3, 4, 8], hourly: 175, fullDay: 1200 },
    { id: 'game', name: { en: 'Game Room', th: 'ห้องเกม' },
      cap: { en: '40–50 people', th: '40–50 คน' },
      desc: { en: 'Third floor. Meetings, trainings, events.', th: 'ชั้น 3 ประชุม อบรม และจัดงาน' },
      from: { en: 'From 1,500฿ / 3 hours', th: 'เริ่มต้น 1,500฿ / 3 ชั่วโมง' },
      hours: [3, 4, 5, 6, 8], block: 1500, extra: 500, fullDay: 4500 },
    { id: 'cafe', name: { en: 'Red Panda Café', th: 'เรดแพนด้าคาเฟ่' },
      cap: { en: 'First floor', th: 'ชั้น 1' },
      desc: { en: 'The whole first-floor café for gatherings and events.', th: 'คาเฟ่ชั้น 1 ทั้งชั้น สำหรับงานรวมตัวและจัดงาน' },
      from: { en: 'From 1,500฿ / 3 hours', th: 'เริ่มต้น 1,500฿ / 3 ชั่วโมง' },
      hours: [3, 4, 5, 6, 8], block: 1500, extra: 500, fullDay: 4500 }
    // The fourth-floor prayer room / meeting hall is not bookable online (special occasions, ask at the front desk).
  ]
};

window.FC_PRICE = function (room, h) {
  if (h === 8) return room.fullDay;
  if (room.hourly) return h * room.hourly;
  return room.block + (h - 3) * room.extra;
};

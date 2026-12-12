# The Fusion Center website

The site for thefusion.center, with booking for the Glass Room, Game Room, and Red Panda Café (1st floor). The 4th-floor prayer room / meeting hall is not bookable online.

- **The website** (the `.html` files and `assets/`) is a plain static site for GitHub Pages.
- **The booking server** (`worker/`) runs free on Cloudflare Workers. It checks each room's Google Calendar, puts new bookings on it, emails the guest a calendar invite, and saves the person as a contact in HubSpot with a note about the booking.

Bookings are confirmed instantly and paid at the Red Panda counter. Every page has an English/Thai toggle.

## How bookings work

1. A visitor picks a room, a day, a length, and a start time. Open times come live from that room's Google Calendar.
2. They enter name, phone or LINE ID, email, and number of people.
3. The server checks the time is still free, then adds an event to the room's calendar. Google emails the guest an invite, and Red Panda's Gmail gets a copy.
4. The person is saved in HubSpot (matched by email) with a note: room, date, time, price, and their notes. New people are added as **non-marketing** contacts, so they do not count toward your marketing contact limit. People already in HubSpot keep their name and marketing status.

To block time (a church service, maintenance, a phone booking), just add an event to that room's calendar. The website hides those times right away.

## Setup (one time)

### 1. Three room calendars (redpanda.cnx@gmail.com)
In Google Calendar, signed in as redpanda.cnx@gmail.com: **Other calendars → + → Create new calendar**. Make three: `Glass Room`, `Game Room`, `Red Panda Café (1st floor)`. Set each one's time zone to **(GMT+07:00) Bangkok**.
For each, open **Settings → Integrate calendar** and copy the **Calendar ID**. Paste them into `worker/wrangler.toml`.

### 2. Google sign-in for the server
1. Go to console.cloud.google.com (as redpanda.cnx@gmail.com) and create a project called `Fusion Booking`.
2. **APIs & Services → Library →** enable **Google Calendar API**.
3. **OAuth consent screen**: External, app name "Fusion Center Booking", add your email. Then click **Publish app** so it's "In production". If it stays in "Testing", the sign-in expires after 7 days and bookings stop.
4. **Credentials → Create credentials → OAuth client ID →** Web application. Add this redirect URI: `https://developers.google.com/oauthplayground`. Copy the **Client ID** and **Client secret**.
5. Go to developers.google.com/oauthplayground. Click the gear, tick **Use your own OAuth credentials**, and paste both. On the left, enter the scope `https://www.googleapis.com/auth/calendar`, then **Authorize APIs** as redpanda.cnx@gmail.com. Google will warn the app is unverified: click **Advanced → Go to Fusion Center Booking**. Then **Exchange authorization code for tokens** and copy the **Refresh token**.

### 3. HubSpot key
In HubSpot: **Settings → Integrations → Private apps** (may be listed as **Legacy apps** under Development) → create an app called "Fusion Center website". Give it the scopes `crm.objects.contacts.read` and `crm.objects.contacts.write` (and `crm.objects.marketing_contacts.write` if HubSpot shows it, so contacts can be set as non-marketing). Copy the access token.

### 4. Put the booking server online (Cloudflare, free)
Create a free account at cloudflare.com. Then on a computer with Node.js:

```
cd worker
npx wrangler login
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GOOGLE_REFRESH_TOKEN
npx wrangler secret put HUBSPOT_TOKEN
npx wrangler deploy
```

It prints an address like `https://fusion-booking.yourname.workers.dev`. Paste it as `apiUrl` in `assets/config.js`.

### 5. The website on GitHub
1. Create a repository (for example `fusion-center-site`) and upload everything in this folder.
2. **Settings → Pages →** deploy from the `main` branch, root folder.
3. Custom domain: `thefusion.center` (the `CNAME` file is already here). Then, where the domain is registered, point it at GitHub: four **A** records for `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and a **CNAME** for `www` → `YOUR-GITHUB-NAME.github.io`. This switches the domain away from Wix, so do it once everything is tested. Then tick **Enforce HTTPS**.

Until the domain moves, test at `https://YOUR-GITHUB-NAME.github.io/fusion-center-site/`. Add that address to `ALLOWED_ORIGINS` in `worker/wrangler.toml` and run `npx wrangler deploy` again.

### 6. Before you switch off Setmore
Add every upcoming Setmore booking to the matching room calendar, so nobody can double-book those times.

## Changing things later

- **Prices, room lengths, hours, closed days**: `assets/config.js` **and** the top of `worker/src/index.js` (the server re-checks prices and hours, so change both). Then redeploy the worker.
- **Photos**: put images in `images/`. In each page, replace a gray placeholder `<div class="photo" ...>Label</div>` with `<div class="photo" style="aspect-ratio:4 / 3"><img src="images/your-photo.jpg" alt="Describe the photo"></div>`.
- **Text**: every piece of text is in pairs: `<span lang="en">…</span><span lang="th">…</span>`. Edit both.
- **Still to fill in**: café hours `[HOURS]`, hostel room types and prices, class times, events, and the menu and hostel booking links (`#menu`, `#hostel-booking`).

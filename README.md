# HoI Week Career Mapping

Registration site for HoI Week career mapping sessions.

Works like a cafe queue:

- **Applicants** scan the QR poster, which opens `/`. They fill in their profile, upload a CV (PDF, max 5 MB) and a portfolio (PDF up to 5 MB and/or a link; bigger portfolios use the link), pick a topic, and get a queue number like `WA-007` (walk-in) or `TA-101` (scheduled booking from `/jadwal`). Walk-ins count up from 1 per topic; a booking's number comes from its slot (day × 100 + its place in that day's scheduled slots by time), so earlier slots always have lower numbers. Their ticket page (`/ticket/…`) updates live: people ahead, estimated wait, and "It's your turn, go to Table 2" when called. The applicant side is Indonesian only.
- **Two ways to come**: `/` (the QR code on the poster and TV) is the **walk-in** queue. `/jadwal` is for **booking a scheduled time**: the applicant picks a free 15-minute slot for their topic (the instructor stays hidden) and still gets a number and a ticket showing the time. Share `/jadwal` before the event.
- **Notifications**: on the ticket page applicants tap "Turn on notifications" (Web Push). Their phone gets a notification when they are almost up and when they are called, even with the screen locked. On iPhone this only works after "Add to Home Screen" (iOS 16.4+); the page explains this. If notifications are off, the open page rings and vibrates instead, and the `/board` screen shows who is being called.
- **Instructors** (`/login` → `/instructor`) see their topic's queue and press **Call next**. Each topic has one line; any free instructor of that topic calls the next number. They can mark a no-show, ring the phone again, or open the applicant's profile and CV.
- **Schedule** (admin → Jadwal): each instructor has 15-minute slots on event day 1 or 2, each either *Terjadwal* (booked in advance) or *Walk-in*. Time with no slot is a break. The HoI Week schedule is built in as one-click "jadwal contoh" per instructor, and the event dates are set there. Instructors see their own timeline with who booked each scheduled slot and a **Panggil** button; **Call next** only picks from the walk-in queue. The `/board` shows what each table is doing now.
- **Admin** (`/admin`): open/close the queue, see everyone's status, put someone back in line, topics, instructors (with a desk/table name shown to applicants), admins, the printable QR poster (`/admin/poster`) and the "now serving" screen (`/board`).

The push keys are created automatically on first use and stored in the database, so there is nothing extra to set up.

Built with Next.js 15 and Supabase (database, private file storage, email sign-in). All data access goes through the server with the service key; the database has row-level security on with no public policies.

## Setup (about 15 minutes)

### 1. Supabase
1. Create a free project at [supabase.com](https://supabase.com). Pick the Singapore region.
2. Open **SQL Editor**, paste the whole of `supabase/migrations/0001_init.sql`, and run it, then the other files in `supabase/migrations/` in order. This creates the tables, the booking logic, the topics (Animation, Documentary, and Broadcasting/Penyiaran from migration 0005) and the private `applications` storage bucket.
3. **Authentication → Sign In / Providers → Email**: keep Email enabled. Keep "Allow new users to sign up" on (the site itself only sends links to listed instructors and admins).
4. **Authentication → URL Configuration**: set **Site URL** to your Vercel address, and add `https://YOUR-SITE.vercel.app/auth/callback` to **Redirect URLs**.
5. **Project Settings → API**: copy the project URL, the anon/publishable key and the service_role/secret key.

> Supabase's built-in email only sends a few sign-in emails per hour. That's fine if instructors sign in at different times (a sign-in lasts for days). If several people need links at once, add a free SMTP sender (for example Resend) under **Authentication → Emails → SMTP Settings**.

### 2. Vercel
1. Import this GitHub repo at [vercel.com/new](https://vercel.com/new).
2. Add the environment variables from `.env.example` (URL, both keys, `NEXT_PUBLIC_SITE_URL`, and your email in `ADMIN_EMAILS`).
3. Deploy. Then go back to Supabase step 4 if the address changed.

### 3. First run
1. Open `/login`, enter your admin email, and click the link in the email.
2. In **Admin → Instructors**: add the instructors with their emails, topics and desk names, and set their passwords.
3. In **Admin → Settings & QR**: print the QR poster and open the "now serving" screen on a TV.

## Branding
Colours are tokens at the top of `src/app/globals.css`. The logo placeholder is in `src/app/layout.tsx`; put the logo file in `public/` and swap it in.

## Local development
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev
```

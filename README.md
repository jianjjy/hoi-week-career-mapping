# HoI Week Career Mapping

Registration site for HoI Week career mapping sessions.

- **Applicants** (`/`): fill in a profile, upload a CV (PDF, max 5 MB) and a portfolio (PDF up to 20 MB and/or a link), pick a topic and a 15-minute time. An instructor of that topic who is free at that time is assigned automatically. Submitting again with the same email replaces the earlier registration. English and Bahasa Indonesia.
- **Instructors** (`/login` → `/instructor`): sign in with an emailed link, see their own schedule with each applicant's CV, or browse all applicants. View only.
- **Admin** (`/admin`): event dates and hours, registration deadline, session length, topics, instructors (their number per topic = seats per time), blocked times, moving or removing bookings, and admins.

Built with Next.js 15 and Supabase (database, private file storage, email sign-in). All data access goes through the server with the service key; the database has row-level security on with no public policies.

## Setup (about 15 minutes)

### 1. Supabase
1. Create a free project at [supabase.com](https://supabase.com). Pick the Singapore region.
2. Open **SQL Editor**, paste the whole of `supabase/migrations/0001_init.sql` and run it, then do the same with `0002_grant_service_role.sql`. This creates the tables, the booking logic, the two topics (Animation, Documentary) and the private `applications` storage bucket.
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
2. In **Admin → Event & schedule**: set the registration deadline and add the event dates and hours.
3. In **Admin → Instructors**: add the instructors with their emails and topics.
4. Share the main page link with applicants.

## Branding
Colours are tokens at the top of `src/app/globals.css`. The logo placeholder is in `src/app/layout.tsx`; put the logo file in `public/` and swap it in.

## Local development
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev
```

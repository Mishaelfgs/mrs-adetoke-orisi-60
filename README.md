# Mrs Adetooke Abiodun Aderemi Orisi @60

A private-until-revealed birthday celebration: written, voice and video tributes, a photo gallery, and an admin dashboard for two people.

Built with React, Vite, TypeScript, Tailwind CSS, Supabase, Vercel Functions and Groq.

## 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run each file in `supabase/migrations/`, in name order, once:
   1. `20261224000100_schema.sql`: tables, access rules and reveal logic
   2. `20261224000200_storage.sql`: storage buckets
   3. `20261224000300_schedule.sql`: the job that opens the celebration on time
3. Open **Authentication > Sign In / Providers** and turn off **Allow new users to sign up**.
4. Copy the project URL, publishable key and secret key from the project's API settings.

The celebration is scheduled to open at 00:00 on 25 December 2026, Lagos time. Change that in the dashboard under **Reveal**.

## 2. Groq

Create an API key at [console.groq.com](https://console.groq.com/keys). `GROQ_MODEL` can be any Groq chat model that supports strict structured outputs. The default is `openai/gpt-oss-120b`.

## 3. Environment variables

Copy `.env.example` to `.env.local` and fill it in. Git ignores `.env.local`.

`VITE_` variables are visible to every visitor. Never add that prefix to a secret.

## 4. Administrators

Run this on your own computer, with the two real email addresses:

```
npm run setup:admins -- first@example.com second@example.com
```

It prints a temporary password for each account, once. Each person signs in at `/admin` and changes it under **Account**. The database refuses a third administrator.

To replace an administrator, delete their user under **Authentication > Users** in Supabase, then run the command with the new email.

## 5. Run it locally

```
npm install
npm run dev
```

Camera and microphone access needs `localhost` or HTTPS.

## 6. Deploy to Vercel

```
vercel login
vercel link
```

Add all six variables from `.env.example` under **Project Settings > Environment Variables**, for Production. Then:

```
vercel --prod
```

`VITE_` variables are built into the site, so deploy again after changing them. You can also push to GitHub and import the repository in Vercel.

## Looking after the celebration

- **Review:** only approved tributes ever appear. Check Written, Voice and Video in the dashboard.
- **Photos:** add them under **Photos**. Star one to use it on the home page. They are public immediately.
- **Reveal:** press **UNLOCK THE CELEBRATION**, or let the schedule do it. **Seal it again** reverses it and switches the schedule off.
- **Music:** the site plays `public/audio/oba-ni-jesu-live.mp3`, set in `src/components/MusicPlayer.tsx`. Use only tracks you have the right to publish. The earlier synthesised "Amazing Grace" (public domain melody, made by `scripts/make-music.mjs`) is still in `public/audio/instrumental.mp3`.

## Limits

| What | Limit |
| --- | --- |
| Video, recorded or uploaded | 90 seconds, 35 MB once watermarked |
| Video file a guest chooses | 200 MB |
| Voice | 3 minutes, 8 MB |
| Written message | 3,000 characters |
| Per connection, each hour | 40 messages, 20 voice, 20 video, 40 writing suggestions |
| Whole site, each day | 2,000 messages, 600 voice, 300 video, 1,500 writing suggestions |

A 90-second video is about 14 MB. Supabase's Free plan includes 1 GB of storage and 5 GB of downloads, so watch usage or upgrade.

## Tests

```
npm test            # database rules and server endpoints
npm run test:e2e    # whole journey in Chrome, with a simulated camera
npm run build
npm run lint
```

Tests run against a local stand-in (`tests/fake-supabase.ts`) and never touch your real project. It does not cover `pg_cron` or real phones, so check those yourself.

## How privacy works

- Visitors have no write access to any table. Submissions go through `/api`, which validates and rate-limits them.
- Row Level Security shows a tribute only when it is approved **and** the celebration is open.
- Uploaded videos are watermarked in the guest's browser (`src/features/recorder/convert.ts`), frame by frame, with the same watermark as camera recordings. The original file is never sent. Their stored names start with `file-`.
- Recordings sit in private buckets. `/api/media` gives a ten-minute link, only for approved recordings after the reveal.
- The reveal rule compares the scheduled time with the clock on every request, so it opens on time even if the background job is late.

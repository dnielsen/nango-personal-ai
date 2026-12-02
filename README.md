
![Logo](https://github.com/dnielsen/nango-personal-ai/blob/main/src/app/icon.png?raw=true)

Video Intro: https://youtu.be/wtlndgW9sqk

# NoteParty

A small collaborative note-taking app for people who attend the same meeting.

- **Get Started** creates a project page. It is listed on the home page under **Notes**.
- Anyone with the link can add notes or links. Links can be clicked, and the page updates for everyone every few seconds.
- After each note, an agent collects every note, scrapes every linked page, and asks Claude for a **Summary**.
- **Add Collaborator** writes the email, the project link, the project date and a timestamp to a Google Form.
- **Send Summary** reads that form and emails the summary (through Gmail) to everyone listed for this project.
- **Choose Calendar Event** lists your Google Calendar meetings from 12 hours before to 12 hours after now. When you
  pick one, the first attendee who isn't the organizer is added to the Google Form. Then the assistant uses tools
  (through Nango) to read the event and any agenda it links to, and writes a meeting-context note as the first entry.

Every outside call goes through [Nango](https://nango.dev): Google Forms, Google Calendar, Gmail, Anthropic, and even the public
web requests (page scraping and the form submission). The app has no login yet and no database. Projects are
saved to `data/db.json`.

Built with Next.js 16, Tailwind and Radix UI. The components follow the same style as
[digohq/app-starter](https://github.com/digohq/app-starter).

## Run it

You need Node 20.9+ (22 recommended), a free [Nango](https://app.nango.dev) account and an
[Anthropic API key](https://console.anthropic.com).

```bash
git clone <this-repo>
cd <this-repo>
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run dev
```

Open http://localhost:3000/setup and click **Connect** for each integration. The app creates any integration
that is missing in your Nango environment.

| Integration        | What you do when you click Connect                                    |
| ------------------ | --------------------------------------------------------------------- |
| Google Forms       | Sign in with the Google account that **owns the form**                |
| Google Calendar & Gmail | Sign in with the Google account whose **calendar** you pick meetings from, and that **sends** summaries. One connection covers both |
| Anthropic (Claude) | Paste your Anthropic API key                                          |
| Public web         | Nothing. It is connected right away                                   |

## Keys (`.env.local`)

| Variable               | Where to get it                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `NANGO_SECRET_KEY`     | Nango dashboard → Environment Settings → Secret key                                                                |
| `GOOGLE_CLIENT_ID`     | Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application)                           |
| `GOOGLE_CLIENT_SECRET` | Same OAuth client                                                                                                  |
| `GOOGLE_FORM_ID`       | Your form's edit URL: `https://docs.google.com/forms/d/<GOOGLE_FORM_ID>/edit`                                      |
| `ANTHROPIC_MODEL`      | Optional. The default is `claude-opus-5-5`                                                                          |

For the Google OAuth client:

1. Add `https://api.nango.dev/oauth/callback` as an authorized redirect URI.
2. Enable the **Google Forms API**, **Google Calendar API** and **Gmail API** in the same Google Cloud project.
3. While the OAuth consent screen is in "Testing" mode, add your Google account as a test user.

If you already created the `google-forms` and `google` integrations in the Nango dashboard yourself,
you can leave the Google variables empty.

**"Access blocked: … has not completed the Google verification process" (Error 403: access_denied)**
means your OAuth consent screen is in Testing mode and the Google account you signed in with is not on its
test-user list. In the Google Cloud console go to **Google Auth Platform → Audience → Test users**, click
**Add users**, add the account, and click Connect again. Do this in the project that owns `GOOGLE_CLIENT_ID`.
Later you may see a "Google hasn't verified this app" warning. Click **Advanced → Go to … (unsafe)** to continue;
this is expected for your own unverified app.

## The Google Form

Make your own form (or reuse the default one if you have access to it). It needs short-answer questions whose
titles include these words:

| Question title contains | Filled with                                                            |
| ----------------------- | ---------------------------------------------------------------------- |
| `Email`                 | The collaborator's email address                                       |
| `Link` or `URL`         | The project page URL                                                   |
| `Date`                  | The date the project was created (a Date question works too)           |
| `Timestamp` (optional)  | When the collaborator was added. Google also records this on its own  |

The form must accept responses **without sign-in**: turn off "Restrict to users in …" and "Collect verified
email addresses". The **/setup** page shows which question was matched to each field.

## How it is put together

```
src/
  app/
    page.tsx                         Home page: Get Started + Notes
    notes/[id]/page.tsx              Note page
    setup/page.tsx                   Connect integrations (Nango Connect UI)
    api/notes/[id]/entries           Save a note, then refresh the summary in the background
    api/notes/[id]/collaborators     Submit the Google Form
    api/notes/[id]/send-summary      Read form responses, then send email through Gmail
    api/notes/[id]/calendar          Link a calendar event: add an attendee, start the meeting assistant
    api/calendar/events              Meetings from 12 hours ago to 12 hours from now
  lib/
    nango.ts          Nango client, integration list, connection lookup
    google-form.ts    Read the form and its responses, submit a response
    gmail.ts          Send email
    calendar.ts       List and read Google Calendar events
    calendar-agent.ts Meeting assistant: Claude calls tools (read event, read page) via Nango
    claude.ts         Claude Messages API call
    web.ts            Public page fetch and HTML-to-text
    summary-agent.ts  Notes + scraped pages → Claude → summary
    db.ts             JSON file store (data/db.json)
```

Notes on the design:

- **Calendar and Gmail share one Google connection** (Nango's `google` integration with both scopes), so users
  sign in to Google once. Gmail calls set `baseUrlOverride` to `https://gmail.googleapis.com`.
- **The meeting assistant is a small tool-use loop.** Claude decides when to call `get_calendar_event` and
  `fetch_page`; each tool runs through the Nango proxy, so the code never touches Google tokens.
- **The Google Forms API cannot submit responses**, so the app posts to the form's public `formResponse` URL. It
  finds the `entry.<id>` field names by reading the form through the Forms API.
- **Each integration uses its most recent Nango connection.** This is because the app has no login yet. When login
  is added, tag connections with the user ID and filter on that instead.
- **Summaries use the Claude API's server-side fallback** (`fallbacks: "default"`). If the main model declines a
  request, Anthropic retries it on a fallback model.
- **The JSON file store suits running on one machine.** For hosting on serverless platforms, swap `src/lib/db.ts`
  for a real database.

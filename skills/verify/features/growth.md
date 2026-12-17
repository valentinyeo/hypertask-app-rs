# Growth & Cohorts

## Sub-features

- Growth screen at `/growth` with the heading Growth & Cohorts.
- Tabs `funnel` and `integrity` from the `tab` query param, default `funnel`.
- Window buttons 7, 30, and 90 days from the `window` query param, default 30.
- Funnel and activation stages with current and previous windows.
- Weekly cohort retention table for paid and trial segments.
- Data integrity tab with signup, activation, and paid invoice counts plus a tracking drift callout.
- Honest empty state when no growth snapshot exists.

## How to get to it (user POV)

Open `https://hypertask.app/growth` from the Growth link in the navigation. Switch tabs and windows inside the page. In a preview or CI runner, request `/growth?tab=integrity&window=90` directly.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --fail "https://preview.example.com/growth?tab=integrity&window=90"
```

For a browser check, confirm the title is Growth & Cohorts, the Growth nav link is active, and the integrity tab shows the Data Integrity table and drift callout.

## Gotchas

- A live anonymous `GET /growth` returns `302` to Cloudflare Access before the app answers.
- Incomplete cohort weeks have null retention and render Pending, never 0% or NaN.
- Unknown `tab` or `window` values fall back to `funnel` and 30 days.
- With an empty store the page shows No growth snapshot yet.

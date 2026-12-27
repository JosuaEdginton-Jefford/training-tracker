# Training tracker

A phone app for the Christmas challenge block (14 Dec 2026 to 17 Jan 2027). It shows today's session, takes your sets, erg splits and food as you type, and works out the rest:

- **Today**: the planned session with sets, reps in reserve and RPE for each lift, what you did last time, and what to lift today (it adds 2.5 kg on upper-body lifts or 5 kg on lower-body lifts once you hit the top of the rep range on every set). Ticks for mobility, core, stretching and push-ups, plus any other activity from the points sheet.
- **Food**: today's calorie target with this week's misses and surpluses rolled in (3,800 a day, never below 3,000 or above 4,600, reset every Monday, Christmas Day and Boxing Day fixed at 3,800) and protein against 130 g.
- **Week**: points banked, the tier multiplier and what's still missing for x1.5, and the rest day bonus.
- **History**: every logged day, CSV downloads for Excel, and an import for the old set log's CSV.

It is a static web app with no build step, hosted on Cloudflare Pages. Data is saved on the device first, so it works at the gym with no signal, and syncs through a small API to a Cloudflare D1 database so your phone and laptop show the same thing. Cloudflare Access puts an email sign-in in front of the whole site, and the API checks the Access token on every request, so nobody else can read or change your data.

This repo holds code only. Your training and food numbers live in your D1 database, never in GitHub.

## Set it up (about 15 minutes, all in the Cloudflare dashboard)

You need a free Cloudflare account. Nothing here needs an API token, and you never need to paste a key anywhere.

1. **Create the database.** In the Cloudflare dashboard, go to Storage & Databases, then D1, and create a database called `training`. The app creates its own table on first use ([`schema.sql`](schema.sql) shows it for reference).
2. **Create the site.** Go to Workers & Pages, choose Create, then the Pages tab, and connect your GitHub. Pick this repo. Leave the framework preset as None and the build command empty, and set the build output directory to `public`. Deploy it. Note the address it gives you, something like `training-tracker.pages.dev`.
3. **Connect the database.** In the Pages project, open Settings, then Bindings, and add a D1 database binding. The variable name must be `DB`, and the database is `training`.
4. **Lock it to your email.** Open Zero Trust from the dashboard sidebar. If it asks you to pick a team name and plan, choose any name and the Free plan. Then go to Access, Applications, add an application, and choose Self-hosted.
   - Application domain: your `pages.dev` address from step 2.
   - Session duration: 1 month, so you don't have to sign in every day.
   - Add a policy with the action Allow, including Emails, with your own email address.
   - Save it.
5. **Tell the API about Access.** Back in the Pages project, go to Settings, then Variables and Secrets, and add these for Production:
   - `TEAM_DOMAIN`: `https://<your-team-name>.cloudflareaccess.com` (Zero Trust shows your team name under Settings)
   - `ALLOWED_EMAIL`: the email address you allowed in step 4
   - `POLICY_AUD` (optional): the application's Audience (AUD) tag, if you can find it, as a second lock
6. **Redeploy.** Go to Deployments and retry the latest deployment, so the binding and variables take effect.
7. **Put it on your phone.** Open the address in Safari, sign in with the code Cloudflare emails you, then tap Share, then Add to Home Screen. On your laptop, open the same address in any browser.
8. **Bring over the old set log.** In the old set log, tap Download for Excel. In this app, go to History and tap Import the old set log's CSV.

The chip in the top corner shows the sync state. "Sync not set up" means steps 1 to 6 aren't finished yet; your data is still saved on that device and uploads once they are.

## Adding a friend

Each person signs in with their own email and only ever sees their own sets and food. The challenge features (points, tiers, erg pieces and the 3,800 rollover) stay on the owner's profile.

1. **Let them in.** In Zero Trust, open the Training application's policy and add their email next to yours.
2. **Add them to the app.** In the Pages project, under Settings, then Variables and Secrets:
   - add their email to `ALLOWED_EMAIL`, separated by commas. Keep your own email first, because the first one is the owner.
   - add or extend `PROFILES` with `their@email.com=nickname`, for example `sam@example.com=sam, alex@example.com=alex`.
3. **Give them a plan.** Add `public/plans/<nickname>.json`, copying [`public/plans/example.json`](public/plans/example.json). It sets their weekly template, sessions, sets, reps in reserve, and calorie and protein targets. Use a nickname rather than a full name, because the repo is public. Until their file exists, they get the starter plan in `default.json`.
4. **Redeploy** (Deployments, then Retry deployment) so the new variables take effect. A new plan file goes live on the next push by itself.

Anyone can add to their own plan without touching code: **Add something extra** at the bottom of each day adds an exercise from the list, a cardio session or class, or anything typed in. It can be for that day only, or ticked to repeat on every session of that kind from then on. The ✕ on an added card removes it.

Every lift has a dropdown of similar movements. Picking one swaps that exercise from then on, for that person only, and a day keeps whatever was logged on it.

## Home plan

While there's no gym or erg, the owner's days switch to a home plan (core, stretch, mobility, push-ups, a pull-up bar circuit and easy runs). It started on 24 Dec 2026 and runs until the date confirmed with **Set date** under **Home plan** at the bottom of the Today page. The routines and the weekly template are in `public/plan.js`. Core is two lifts of 3 sets, alternating by day, and ticks itself once both are logged.

## Changing the plan

The owner's challenge plan lives in [`public/plan.js`](public/plan.js); friends' plans are the JSON files in [`public/plans`](public/plans). In plan.js you'll find the start date, sets and reps in reserve per week, erg splits, the exercises for each gym day, the swap lists, the points sheet and the food rules. Edit, push, and Cloudflare redeploys in about a minute.

## Tests

```
npm test
```

This checks the plan, food and points maths against last week's real numbers, and checks that the API refuses missing, expired, forged or wrong-audience tokens.

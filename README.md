# tools

## Checklist
Live at https://family-checklist-3sc.pages.dev, behind a password. Cloudflare Pages project `family-checklist`: root folder `checklist`, output folder `public`, no build command. Every push to `main` goes online by itself.

- `checklist/public/index.html`: the whole checklist. **Edit this file.** Lists, ticks and settings are saved in each device's browser.
- `checklist/functions/_middleware.js`: the password check. The password is the Cloudflare secret `CHECKLIST_PASSWORD`; `SESSION_SECRET` signs the login. Devices stay signed in: every visit renews the login for 400 days, the most a browser allows. "Fail open" must stay off in Cloudflare.
- `checklist/public/handover.js`: takes a device's lists and ticks over from the old address, once.
- `checklist/index.html`: the old public address (xzky.github.io/tools/checklist/), which now only forwards to the new one.

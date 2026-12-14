# Claude Guidelines — Workout Tracker

## Related Repos
- **Active development happens in this repo.** We plan to eventually migrate into a multi-user, app-store-distributable product in `../workout-tracker-app`, but for now all work happens here — this is the live codebase.
- `../workout-tracker-app` — paused Expo/React Native app rebuild. Not active; don't develop against it unless told otherwise.
- `../workout-tracker-api` — planned backend (AWS API Gateway + Lambda + Cognito + DynamoDB) intended to eventually replace this repo's direct-DynamoDB-from-browser calls.

## Workflow
- **Confirm before coding** — discuss and propose first; implement only when explicitly asked
- **Don't commit** unless explicitly asked
- **Run tests before every commit** — `cd frontend && npm test`; fix any failures before committing. Don't add tests unless explicitly asked.
- **Bump the version** on every shipped change — assume minor unless told otherwise; update the version string in `frontend/src/constants/version.js`

## Code Style
- **Minimal changes** — no abstractions, refactors, or cleanup beyond what the task requires
- **No overengineering** — don't design for hypothetical future requirements
- **Good practices** — no comments explaining what the code does; no duplicate state; no unnecessary complexity
- **Fix all call sites** — when fixing a bug, scan for the same pattern elsewhere and fix them together

## UI/UX
- **Style guide** — see `STYLE.md` for button conventions, label rules (× vs Remove), chip/tag patterns, and iOS considerations
- **Describe before implementing** — for any UI/UX change, explain the approach and get approval first
- **Propose alternatives sparingly** — only suggest a different approach if it is genuinely better than what was asked AND follows established UI/UX best practices; otherwise implement as requested
- **Mobile-first** — this is a PWA used on iOS; watch for tap target sizes, input zoom (font-size < 16px triggers iOS zoom), and scroll behavior

## Data & CSS
- **Guard against missing fields** — DynamoDB records from older writes may lack fields; always use `?.` and `|| ''` fallbacks in sorts and filters
- **CSS specificity** — component-level styles override global rules; account for this when writing shared styles

## Backups & DynamoDB scripts
- **Back up before risky data changes** — run `node scripts/backup-db.mjs`; it dumps every DynamoDB item to `exports/backup-<timestamp>.json` (gitignored, durable). Restore by re-`put`ting the `items` from that JSON.
- The table (`workout-tracker-db`) **cannot be `Scan`ned** (IAM denies it, and the AWS creds live in the browser, so least-privilege is intentional). Enumerate via known partition keys instead — see `backup-db.mjs` for the full list.
- Maintenance scripts read AWS creds from `frontend/.env.local`; run them as `node scripts/<name>.mjs` (never echo the creds). Key ones: `migrate-workouts`, `create-workout`, `delete-workout-day`, `backup-db`, `sync-exercise-library`, `export-csv`.

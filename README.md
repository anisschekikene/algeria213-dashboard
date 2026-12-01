# Algeria213 Daily Dashboard (`algeria213-dashboard`)

Daily utility dashboard for `r/Algeria_213` inside a single pinned Reddit Devvit Web post:

- Official Bank and Square Port-Said DZD exchange rates (`EUR`, `USD`, `GBP`, `CAD`, and major secondary currencies) with a DZD converter.
- Wilaya selector for live weather and official Algerian Ministry of Religious Affairs prayer times (Aladhan Method 19).
- Upcoming Algerian public holidays.
- Moderator override controls for Square Buy/Sell quotes and market notes.

## Fetch Domains

This app only performs read-only `GET` requests to fetch public currency, weather, and prayer-time data:

- `open.er-api.com`: Fetches public official exchange rate JSON (`https://open.er-api.com/v6/latest/USD`) to compute DZD rates.
- `api.open-meteo.com`: Fetches public weather forecasts for Algerian wilaya coordinates.
- `api.aladhan.com`: Fetches daily prayer times for Algerian cities using Method 19 (Ministry of Religious Affairs and Wakfs of Algeria).

Square Port-Said parallel market quotes can be updated directly by subreddit moderators in the Mod tab (stored in Devvit Redis). No Reddit user data or credentials are sent to any external domain.

## Commands

- `npm run dev`: Starts `devvit playtest` targeting `r/Algeria_213_TEST`.
- `npm test`: Runs TypeScript typechecking, ESLint, Vitest unit tests, and Vite production build.
- `npm run deploy`: Runs checks and uploads a new version (`devvit upload`).
- `npm run launch`: Deploys and submits for Reddit review (`devvit publish`).

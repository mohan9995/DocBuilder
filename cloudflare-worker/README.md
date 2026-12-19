# DocBuilder Global Counter — Cloudflare Worker Setup (Free Tier)

This Worker stores DocBuilder's anonymous aggregate counts (`visitors` starting at **105** and `documents` starting at **225**) with zero personal data, filenames, or document contents.

## 5-Minute Setup

1. Sign in to [Cloudflare Dashboard](https://dash.cloudflare.com/) (free account).
2. Go to **Storage & Databases → KV** and click **Create a namespace**. Name it `DOCBUILDER_STATS`.
3. Go to **Workers & Pages → Create → Create Worker** (e.g. `docbuilder-counter`).
4. Paste the contents of [`counter-worker.js`](./counter-worker.js) into the Worker editor and click **Deploy**.
5. Open your Worker's **Settings → Variables and Secrets → KV Namespace Bindings** and add:
   - **Variable name:** `DOCBUILDER_STATS`
   - **KV namespace:** `DOCBUILDER_STATS`
6. Copy your Worker URL (e.g. `https://docbuilder-counter.<your-subdomain>.workers.dev`).
7. Add it as a Vite environment variable before building/deploying DocBuilder:
   ```bash
   VITE_COUNTER_API_URL=https://docbuilder-counter.<your-subdomain>.workers.dev npm run deploy
   ```
   Or save it in a local `.env.production` file:
   ```env
   VITE_COUNTER_API_URL=https://docbuilder-counter.<your-subdomain>.workers.dev
   ```

Until `VITE_COUNTER_API_URL` is set, DocBuilder gracefully falls back to an on-device `localStorage` counter seeded at `105` visitors and `225` documents so there are zero broken network requests.

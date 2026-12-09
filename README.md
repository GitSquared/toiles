# Toiles

Toiles is an early-stage macOS wallpaper app for discovering and living with art.

The first version will explore assigning a light and a dark collection to the macOS appearance. Images and their attribution should stay together. The app should work against a small sample catalog without access to any private infrastructure.

## Development

Keep credentials, personal image collections, deployment links, and machine-specific settings outside this repository. Commit only example configuration with placeholder values. Only use sample artwork with documented reuse rights, and keep source and attribution with each work.

No license has been selected yet.

### Gallery prototype

Use Node.js 26 and run:

```sh
npm ci
npm run dev
```

With no credentials the gallery uses a small open-access sample catalog. The production workflow discovers public-domain paintings from an open museum catalog. It keeps the artwork, its source link, rights, and credit together. AI helps choose paintings; museum metadata, not AI, determines eligibility and attribution.

Each painting has its own URL (`/paintings/<id>`), so a view can be linked, reloaded, and closed with the browser, while the image stays behind the deployment's existing access protection.

Production uses a private Vercel Blob store linked to this project and a server-only `CRON_SECRET` to authenticate the scheduler. AI Gateway can use the deployed project's identity; only set `AI_GATEWAY_API_KEY` for environments that require a separate key. Vercel, museum, and model credentials are not required for local browsing and must never be embedded in the frontend.

# Liu.Tube

Liu.Tube is a Vite/React frontend with a Vercel serverless endpoint for YouTube download links.

## Deploy to Vercel

Import this repository into Vercel. Use `npm run build` as the build command and `dist` as the output directory. GitHub Pages cannot run the `/api/download` function, so the site must be served by Vercel for downloads to work.

Add these provider credentials as Vercel environment variables when available:

- `EVOGB_KEY` or `EVOGB_API_KEY`
- `ORBITX_API_KEY`
- `DVYER_API_KEY`
- `MANCOS_API_KEY` (MP4 fallback)

The existing EVOGB/OrbitX compatibility key is used when no key is configured. Add `yt.liuofc.me` as a Vercel domain and update its DNS records to the values Vercel provides. The repository's `CNAME` file is set to this current domain.

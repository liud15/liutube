# Liu.Tube

Liu.Tube is a Vite/React frontend with a Vercel serverless endpoint that uses the EtaCloud, cnv.cx, yt-dl-v3, and InnerTube scrapers to download media.

## Deploy to Vercel

Import this repository into Vercel. Use `npm run build` as the build command and `dist` as the output directory. GitHub Pages cannot run the `/api/download` function, so the site must be served by Vercel for downloads to work.

The scrapers do not require the EVOGB, OrbitX, DVYER, or Mancos API keys. Optional `YT_DL_V3_KEY` and `YT_DL_V3_API` environment variables can override the yt-dl-v3 defaults. The Vercel function is configured for up to five minutes because the scrapers retrieve and validate the media before streaming it to the browser. Add `yt.liuofc.me` as a Vercel domain and update its DNS records to the values Vercel provides. The repository's `CNAME` file is set to this current domain.

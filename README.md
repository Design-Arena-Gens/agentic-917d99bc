# Agentic YouTube Creator

Automate YouTube content creation: input a script and produce a fully edited video with visuals, optional AI voice-over, synthesized background music, SEO metadata, and direct YouTube upload (OAuth client-side).

## Quick start

1. Install dependencies:

```bash
npm install
```

2. Optional: set environment variables in `.env.local`:

- `OPENAI_API_KEY` for AI voice-over (TTS)
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` for YouTube upload (OAuth)

3. Run locally:

```bash
npm run dev
```

4. Open http://localhost:3000 and paste your script. Click "Generate Video".

5. Download MP4 or authorize YouTube to upload automatically.

## Notes

- Voice-over is optional; if `OPENAI_API_KEY` is not configured, the app will still produce a video with synthesized background music.
- YouTube upload requires setting up an OAuth Client ID for a Web app in Google Cloud Console with the YouTube Data API v3 enabled.
- All heavy rendering happens in the browser via ffmpeg.wasm.

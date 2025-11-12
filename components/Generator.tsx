"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SEO = { title: string; description: string; tags: string[] };

const CORE_JS = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/ffmpeg-core.js";

function estimateDurationSeconds(text: string): number {
  const words = (text.match(/\w+/g) || []).length;
  const seconds = Math.max(3, Math.round(words / 3)); // ~180 wpm -> 3 wps
  return seconds;
}

function splitScript(script: string): { title: string; blocks: string[] } {
  const titleMatch = script.match(/^\s*Title\s*:\s*(.*)$/im);
  const title = titleMatch?.[1]?.trim() || "Untitled Video";
  const body = script.replace(/^\s*Title\s*:.*/i, "").trim();
  const blocks = body
    .split(/\n\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  return { title, blocks };
}

function generateSEO(script: string): SEO {
  const { title, blocks } = splitScript(script);
  const joined = blocks.join(" ").slice(0, 4000);
  const keyPhrases = Array.from(
    new Set(
      joined
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3)
    )
  );
  const tags = keyPhrases.slice(0, 20);
  const description = blocks.slice(0, 5).join(" ")
    .replace(/\s+/g, " ")
    .slice(0, 4900);
  return { title, description, tags };
}

async function maybeTTS(script: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: script })
    });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch {
    return null;
  }
}

async function renderSlidesToPNGs(blocks: string[], width = 1280, height = 720): Promise<Blob[]> {
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const ctx = off.getContext("2d")!;

  const blobs: Blob[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const text = blocks[i];
    // Background gradient
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, "#0ea5e9");
    g.addColorStop(1, "#7c3aed");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    // Overlay panel
    ctx.fillStyle = "rgba(12, 20, 38, 0.76)";
    ctx.fillRect(48, 48, width - 96, height - 96);

    // Title band
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 42px system-ui, -apple-system, Segoe UI, Roboto";
    const header = `Scene ${i + 1}`;
    ctx.fillText(header, 72, 110);

    // Body text wrapping
    const lines: string[] = [];
    const words = text.split(/\s+/);
    let line = "";
    ctx.font = "28px system-ui, -apple-system, Segoe UI, Roboto";
    const maxWidth = width - 160;

    for (const w of words) {
      const test = line ? line + " " + w : w;
      const metrics = ctx.measureText(test);
      if (metrics.width > maxWidth) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);

    ctx.fillStyle = "#e5e7eb";
    let y = 160;
    for (const l of lines) {
      ctx.fillText(l, 72, y);
      y += 40;
    }

    // Decorative circles
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    for (let k = 0; k < 8; k++) {
      const r = 8 + (k * 9) % 28;
      const x = 90 + k * 130;
      const y0 = height - 120 + ((k * 37) % 60) - 30;
      ctx.beginPath();
      ctx.arc(x, y0, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const blob = await new Promise<Blob>((resolve) => off.toBlob((b) => resolve(b!), "image/png"));
    blobs.push(blob);
  }

  return blobs;
}

async function composeVideo({
  script,
  onLog
}: {
  script: string;
  onLog: (msg: string) => void;
}): Promise<Blob> {
  // Dynamically import ffmpeg to avoid TypeScript/SSR export quirks
  const ffmpegMod: any = await import("@ffmpeg/ffmpeg");
  const createFFmpeg = ffmpegMod.createFFmpeg ?? ffmpegMod.default?.createFFmpeg ?? ffmpegMod.FFmpeg?.createFFmpeg;
  const fetchFile = ffmpegMod.fetchFile ?? ffmpegMod.default?.fetchFile;

  const { blocks } = splitScript(script);
  const durations = blocks.map((b) => estimateDurationSeconds(b));
  const totalSeconds = durations.reduce((a, b) => a + b, 0);

  const ffmpeg = createFFmpeg({ log: false, corePath: CORE_JS });
  onLog("Loading ffmpeg.wasm...");
  await ffmpeg.load();

  onLog("Preparing visuals...");
  const slidePNGs = await renderSlidesToPNGs(blocks);
  for (let i = 0; i < slidePNGs.length; i++) {
    ffmpeg.FS("writeFile", `slide_${i}.png`, await fetchFile(slidePNGs[i]));
  }

  onLog("Generating AI voice-over (if configured)...");
  const ttsAudio = await maybeTTS(script);
  if (ttsAudio) {
    ffmpeg.FS("writeFile", "voice.mp3", ttsAudio);
  }

  onLog("Synthesizing background music...");
  // Background sine pad at low volume
  // Example: sine wave at 200Hz, stereo, fade in/out, length totalSeconds
  const bgArgs = [
    "-f", "lavfi",
    "-i", `sine=frequency=200:sample_rate=44100:duration=${totalSeconds}`,
    "-filter_complex",
    "[0:a]aformat=fltp:44100:stereo,volume=0.03,afade=t=in:ss=0:d=2,afade=t=out:st=${Math.max(0, totalSeconds - 2)}:d=2[a]",
    "-map", "[a]",
    "-y", "bg.wav"
  ];
  await ffmpeg.run(...bgArgs);

  onLog("Rendering slide videos...");
  // Make a short mp4 for each slide with its own duration
  for (let i = 0; i < slidePNGs.length; i++) {
    const d = Math.max(2, durations[i]);
    const args = [
      "-loop", "1",
      "-t", String(d),
      "-i", `slide_${i}.png`,
      "-vf", "format=yuv420p,scale=1280:720",
      "-r", "30",
      "-pix_fmt", "yuv420p",
      "-y", `v_${i}.mp4`
    ];
    await ffmpeg.run(...args);
  }

  onLog("Concatenating video segments...");
  // Create concat list
  const concatList = slidePNGs.map((_, i) => `file v_${i}.mp4`).join("\n");
  ffmpeg.FS("writeFile", "concat.txt", new TextEncoder().encode(concatList));
  await ffmpeg.run(
    "-f", "concat",
    "-safe", "0",
    "-i", "concat.txt",
    "-c", "copy",
    "-y", "video.mp4"
  );

  onLog("Mixing audio tracks...");
  // Mix TTS (if exists) with background pad; else use only background
  if (ttsAudio) {
    await ffmpeg.run(
      "-i", "video.mp4",
      "-i", "voice.mp3",
      "-i", "bg.wav",
      "-filter_complex",
      "[1:a]volume=1.0[a1];[2:a]volume=1.0[a2];[a1][a2]amix=inputs=2:duration=first:dropout_transition=2[mix]",
      "-map", "0:v",
      "-map", "[mix]",
      "-c:v", "copy",
      "-shortest",
      "-y", "output.mp4"
    );
  } else {
    await ffmpeg.run(
      "-i", "video.mp4",
      "-i", "bg.wav",
      "-map", "0:v",
      "-map", "1:a",
      "-c:v", "copy",
      "-shortest",
      "-y", "output.mp4"
    );
  }

  onLog("Finalizing artifact...");
  const data = ffmpeg.FS("readFile", "output.mp4");
  return new Blob([data.buffer], { type: "video/mp4" });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Generator({ example }: { example: string }) {
  const [script, setScript] = useState(example);
  const [logs, setLogs] = useState<string[]>([]);
  const [seo, setSEO] = useState<SEO | null>(null);
  const [videoURL, setVideoURL] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pushLog = useCallback((m: string) => setLogs((p) => [...p, m]), []);

  const onGenerate = useCallback(async () => {
    setBusy(true);
    setLogs([]);
    setVideoURL(null);
    try {
      setSEO(generateSEO(script));
      const b = await composeVideo({ script, onLog: (m) => pushLog(m) });
      const url = URL.createObjectURL(b);
      setVideoURL(url);
    } catch (e: any) {
      pushLog("Error: " + (e?.message || String(e)));
    } finally {
      setBusy(false);
    }
  }, [script, pushLog]);

  // YouTube OAuth client loader (gapi) and upload function
  const googleReadyRef = useRef(false);
  const [ytAuthed, setYtAuthed] = useState(false);
  const [ytStatus, setYtStatus] = useState<string>("");

  useEffect(() => {
    const scriptTag = document.createElement("script");
    scriptTag.src = "https://apis.google.com/js/api.js";
    scriptTag.onload = () => {
      // @ts-ignore
      window.gapi.load("client:auth2", async () => {
        googleReadyRef.current = true;
        setYtStatus("Google API loaded");
      });
    };
    document.body.appendChild(scriptTag);
    return () => scriptTag.remove();
  }, []);

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  const signInYouTube = useCallback(async () => {
    if (!googleReadyRef.current) return;
    // @ts-ignore
    const gapi = window.gapi;
    setYtStatus("Initializing Google client...");
    await gapi.client.init({
      apiKey: undefined,
      clientId: googleClientId,
      scope: "https://www.googleapis.com/auth/youtube.upload",
      discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/youtube/v3/rest"],
    });
    const auth = gapi.auth2.getAuthInstance();
    if (!auth.isSignedIn.get()) {
      await auth.signIn();
    }
    setYtAuthed(true);
    setYtStatus("YouTube authorized");
  }, [googleClientId]);

  const uploadToYouTube = useCallback(async () => {
    if (!videoURL) return;
    // @ts-ignore
    const gapi = window.gapi;
    setYtStatus("Uploading to YouTube...");

    const se = seo || generateSEO(script);

    const res = await fetch(videoURL);
    const blob = await res.blob();

    const metadata = {
      snippet: {
        title: se.title,
        description: se.description,
        tags: se.tags,
        categoryId: "27" // Education
      },
      status: {
        privacyStatus: "private"
      }
    };

    const boundary = "-------314159265358979323846";
    const delimiter = "\r\n--" + boundary + "\r\n";
    const closeDelim = "\r\n--" + boundary + "--";

    const metadataPart = new Blob([JSON.stringify(metadata)], { type: "application/json" });

    const multipartBody = new Blob([
      delimiter,
      "Content-Type: application/json; charset=UTF-8\r\n\r\n",
      metadataPart,
      "\r\n--" + boundary + "\r\n",
      "Content-Type: video/mp4\r\n\r\n",
      blob,
      closeDelim
    ], { type: `multipart/related; boundary=${boundary}` });

    const upload = await gapi.client.request({
      path: "/upload/youtube/v3/videos",
      method: "POST",
      params: { part: "snippet,status" },
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    });

    setYtStatus("Upload complete: " + (upload?.result?.id || "success"));
  }, [videoURL, script, seo]);

  const canYouTube = !!googleClientId;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>Script</label>
          <textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            rows={18}
            style={{ width: '100%', background: '#0f172a', color: '#e5e7eb', border: '1px solid #1f2937', borderRadius: 12, padding: 12, outline: 'none' }}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={onGenerate} disabled={busy}
              style={{ background: busy ? '#374151' : 'linear-gradient(135deg, #7c3aed, #22d3ee)', border: 'none', color: 'white', padding: '10px 14px', borderRadius: 10, cursor: busy ? 'not-allowed' : 'pointer' }}>
              {busy ? 'Generating...' : 'Generate Video'}
            </button>
            {videoURL && (
              <>
                <button onClick={() => downloadBlob(new Blob(), "")} style={{ display: 'none' }} />
                <button onClick={() => { fetch(videoURL).then(r => r.blob()).then(b => downloadBlob(b, 'video.mp4')); }}
                  style={{ background: '#1f2937', border: '1px solid #374151', color: '#e5e7eb', padding: '10px 14px', borderRadius: 10, cursor: 'pointer' }}>
                  Download MP4
                </button>
              </>
            )}
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: '#6b7280' }}>
            Tip: Include a line like "Title: Your Topic" to set the video title.
          </div>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>Preview</label>
          <div style={{ background: '#0f172a', border: '1px solid #1f2937', borderRadius: 12, padding: 12 }}>
            {videoURL ? (
              <video src={videoURL} controls style={{ width: '100%', borderRadius: 8 }} />
            ) : (
              <div style={{ height: 320, display: 'grid', placeItems: 'center', color: '#6b7280' }}>
                Your video preview will appear here after generation.
              </div>
            )}
          </div>
          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'block', fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>Logs</label>
            <div style={{ background: '#0f172a', border: '1px solid #1f2937', borderRadius: 12, padding: 12, maxHeight: 160, overflow: 'auto', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 }}>
              {logs.length === 0 ? <div style={{ color: '#6b7280' }}>No logs yet.</div> : logs.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>SEO</label>
          <div style={{ background: '#0f172a', border: '1px solid #1f2937', borderRadius: 12, padding: 12 }}>
            {seo ? (
              <>
                <div><strong>Title:</strong> {seo.title}</div>
                <div style={{ marginTop: 6 }}><strong>Description:</strong> <span style={{ color: '#9ca3af' }}>{seo.description}</span></div>
                <div style={{ marginTop: 6 }}><strong>Tags:</strong> <span style={{ color: '#9ca3af' }}>{seo.tags.join(', ')}</span></div>
              </>
            ) : (
              <div style={{ color: '#6b7280' }}>Generate to see SEO suggestions.</div>
            )}
          </div>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>YouTube Upload</label>
          <div style={{ background: '#0f172a', border: '1px solid #1f2937', borderRadius: 12, padding: 12 }}>
            {!canYouTube && (
              <div style={{ color: '#f59e0b', fontSize: 13, marginBottom: 8 }}>
                Set NEXT_PUBLIC_GOOGLE_CLIENT_ID to enable direct YouTube upload.
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={signInYouTube} disabled={!canYouTube || ytAuthed}
                style={{ background: '#1f2937', border: '1px solid #374151', color: '#e5e7eb', padding: '8px 12px', borderRadius: 10, cursor: !canYouTube || ytAuthed ? 'not-allowed' : 'pointer' }}>
                {ytAuthed ? 'Authorized' : 'Authorize YouTube'}
              </button>
              <button onClick={uploadToYouTube} disabled={!canYouTube || !ytAuthed || !videoURL}
                style={{ background: '#1f2937', border: '1px solid #374151', color: '#e5e7eb', padding: '8px 12px', borderRadius: 10, cursor: (!canYouTube || !ytAuthed || !videoURL) ? 'not-allowed' : 'pointer' }}>
                Upload Automatically
              </button>
            </div>
            <div style={{ marginTop: 8, color: '#9ca3af', fontSize: 12 }}>{ytStatus}</div>
            <div style={{ marginTop: 8, color: '#6b7280', fontSize: 12 }}>
              After authorization, the app uploads the generated MP4 with SEO metadata automatically.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

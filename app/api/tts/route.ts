import { NextRequest } from "next/server";

export const runtime = "edge";

export async function POST(req: NextRequest) {
  try {
    const { text } = await req.json();
    if (typeof text !== 'string' || text.trim().length === 0) {
      return new Response("Bad Request", { status: 400 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      // Graceful fallback: no TTS if key missing
      return new Response("", { status: 204 });
    }

    // OpenAI TTS: model and voice configurable; returning MP3 audio
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "alloy",
        input: text,
        format: "mp3"
      })
    });

    if (!r.ok) {
      return new Response("", { status: 204 });
    }

    const arrayBuffer = await r.arrayBuffer();
    return new Response(arrayBuffer, {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" }
    });
  } catch (e) {
    return new Response("", { status: 204 });
  }
}

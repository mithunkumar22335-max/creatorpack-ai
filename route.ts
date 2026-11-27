import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { generateDemoPackaging } from "@/lib/demo-generator";
import { Niche, PackagingResult } from "@/lib/types";

const VALID_NICHES: Niche[] = ["Tech", "Finance", "Education", "Podcast"];

const packagingSchema = {
  type: Type.OBJECT,
  properties: {
    titles: {
      type: Type.ARRAY,
      description: "Exactly 5 high-CTR YouTube titles.",
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          ctrScore: { type: Type.NUMBER, description: "Predicted CTR score from 1.0 to 10.0" },
          hookAngle: { type: Type.STRING, description: "Psychological trigger, e.g. Curiosity Gap" },
          whyItWorks: { type: Type.STRING, description: "One crisp sentence explaining the click appeal." },
        },
        required: ["title", "ctrScore", "hookAngle", "whyItWorks"],
      },
    },
    thumbnails: {
      type: Type.ARRAY,
      description: "Exactly 3 thumbnail blueprint concepts.",
      items: {
        type: Type.OBJECT,
        properties: {
          conceptName: { type: Type.STRING },
          textOverlay: {
            type: Type.STRING,
            description: "Bold thumbnail text overlay, STRICTLY maximum 4 words.",
          },
          colorPalette: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                hex: { type: Type.STRING, description: "Hex color code like #EF4444" },
                role: { type: Type.STRING, description: "Short role description" },
              },
              required: ["hex", "role"],
            },
          },
          visualLayout: { type: Type.STRING, description: "Detailed composition breakdown." },
          focalElement: { type: Type.STRING, description: "Primary eye-magnet element." },
        },
        required: ["conceptName", "textOverlay", "colorPalette", "visualLayout", "focalElement"],
      },
    },
    shorts: {
      type: Type.ARRAY,
      description: "Exactly 3 viral YouTube Shorts scripts repurposed from the content.",
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          openingHook: { type: Type.STRING, description: "Punchy 3-second opening spoken hook." },
          estimatedDuration: { type: Type.STRING, description: "Estimated duration like 38s" },
          scriptBody: { type: Type.STRING, description: "Complete spoken script after the hook." },
          visualCue: { type: Type.STRING, description: "Editing, B-roll, and caption pacing cue." },
        },
        required: ["title", "openingHook", "estimatedDuration", "scriptBody", "visualCue"],
      },
    },
  },
  required: ["titles", "thumbnails", "shorts"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const topic = typeof body.topic === "string" ? body.topic.trim() : "";
    const niche: Niche = VALID_NICHES.includes(body.niche) ? body.niche : "Tech";
    const script = typeof body.script === "string" ? body.script.trim() : "";
    const userApiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";

    if (!topic) {
      return NextResponse.json({ error: "Please enter a YouTube Video Topic." }, { status: 400 });
    }

    const apiKey = userApiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const demo = generateDemoPackaging(topic, niche);
      return NextResponse.json(demo);
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `You are CreatorPack AI, an elite YouTube CTR strategist, thumbnail art director, and Shorts retention writer.

Video Topic: ${topic}
Target Niche: ${niche}
Rough Script / Transcript:
${script || "(No transcript provided — generate high-impact packaging from the topic and niche.)"}

Generate a complete YouTube packaging suite:
1. Exactly 5 High-CTR Titles tailored to ${niche} viewers on YouTube. Give each a realistic predicted CTR score from 1.0 to 10.0, the psychological hook angle, and a concise 1-sentence rationale. Keep titles punchy and mobile-friendly.
2. Exactly 3 Thumbnail Blueprints. CRITICAL: Each thumbnail's textOverlay MUST be 4 words or fewer (max 4 words). Include 3-4 hex color swatches with roles, a clear focalElement, and a vivid visualLayout description.
3. Exactly 3 Viral YouTube Shorts scripts repurposed from the core insight. Each must have a scroll-stopping 3-second openingHook, an estimatedDuration (e.g. "36s", "45s"), a visualCue for the editor, and a tight spoken scriptBody.`;

    const response = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: packagingSchema,
        temperature: 0.8,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API.");
    }

    const parsed = JSON.parse(text) as PackagingResult;

    // Enforce max 4 words on thumbnail textOverlay as a safety guard
    const sanitizedThumbnails = (parsed.thumbnails || []).slice(0, 3).map((th) => ({
      ...th,
      textOverlay: th.textOverlay.trim().split(/\s+/).slice(0, 4).join(" "),
    }));

    return NextResponse.json({
      titles: (parsed.titles || []).slice(0, 5),
      thumbnails: sanitizedThumbnails,
      shorts: (parsed.shorts || []).slice(0, 3),
      mode: "gemini",
    } satisfies PackagingResult);
  } catch (err) {
    console.error("Gemini generation error:", err);
    const message = err instanceof Error ? err.message : "Failed to generate packaging.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

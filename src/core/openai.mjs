import { openAsBlob } from "node:fs";

export async function transcribeAudio({ audioPath, apiKey, model }) {
  const form = new FormData();
  const blob = await openAsBlob(audioPath, { type: "audio/mpeg" });
  form.append("file", blob, "audio.mp3");
  form.append("model", model);
  form.append("response_format", "json");
  if (model === "gpt-4o-transcribe-diarize") {
    form.append("chunking_strategy", "auto");
  }

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (!response.ok) {
    throw new Error(`文字起こしに失敗しました: ${await response.text()}`);
  }
  const json = await response.json();
  return String(json.text ?? "").trim();
}

function extractTextFromResponse(json) {
  if (typeof json.output_text === "string") {
    return json.output_text;
  }
  const chunks = [];
  for (const item of json.output ?? []) {
    for (const content of item.content ?? []) {
      if (typeof content.text === "string") chunks.push(content.text);
    }
  }
  return chunks.join("\n").trim();
}

export async function generateComments({
  apiKey,
  model,
  prompt,
  transcript,
  duration,
  commentCount,
}) {
  const schema = {
    type: "object",
    additionalProperties: false,
    properties: {
      comments: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            text: { type: "string" },
            startSecond: { type: "number" },
            laneIndex: { type: "integer" },
          },
          required: ["text", "startSecond", "laneIndex"],
        },
      },
    },
    required: ["comments"],
  };

  const systemPrompt = [
    "あなたは日本語の短尺動画に、ニコニコ動画風の短い流れるコメントを付ける編集者です。",
    "コメントは視聴者のリアクションとして自然にし、動画の発話内容に合わせて配置します。",
    "各コメントは原則15文字以内、過度な暴言や個人攻撃は禁止です。",
    "laneIndex は 0 から 6 の整数にしてください。",
    "startSecond は動画全体に偏りすぎないように、0秒から動画終了直前まで分散してください。",
    prompt.trim() ? `追加方針:\n${prompt.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = [
    `動画尺: ${duration.toFixed(2)}秒`,
    `必要コメント数: ${commentCount}`,
    "文字起こし:",
    transcript,
  ].join("\n");

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: systemPrompt }],
        },
        {
          role: "user",
          content: [{ type: "input_text", text: userPrompt }],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "nico_comments",
          strict: true,
          schema,
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`コメント生成に失敗しました: ${await response.text()}`);
  }

  const rawText = extractTextFromResponse(await response.json());
  const parsed = JSON.parse(rawText);
  return parsed.comments.slice(0, commentCount).map((comment, index) => ({
    text: String(comment.text ?? "").replace(/\s+/g, "").slice(0, 24),
    startFrame: Math.max(0, Math.round(Number(comment.startSecond ?? 0) * 30)),
    laneIndex: Number.isInteger(comment.laneIndex) ? comment.laneIndex % 7 : index % 7,
  }));
}

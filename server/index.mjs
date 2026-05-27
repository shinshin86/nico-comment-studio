import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, openAsBlob } from "node:fs";
import {
  copyFile,
  mkdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import Busboy from "busboy";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const JOBS_DIR = path.join(ROOT, "work", "jobs");
const GENERATED_DIR = path.join(PUBLIC_DIR, "generated");
const PORT = Number(process.env.PORT ?? 4173);
const jobs = new Map();

await mkdir(JOBS_DIR, { recursive: true });
await mkdir(GENERATED_DIR, { recursive: true });

function createJob() {
  const id = randomUUID();
  const snapshot = {
    id,
    status: "queued",
    stage: "queued",
    progress: 0,
    logs: [],
    createdAt: new Date().toISOString(),
  };
  jobs.set(id, snapshot);
  return snapshot;
}

function updateJob(id, patch) {
  const current = jobs.get(id);
  if (!current) return;
  Object.assign(current, patch);
}

function logJob(id, message) {
  const current = jobs.get(id);
  if (!current) return;
  const time = new Date().toLocaleTimeString("ja-JP", { hour12: false });
  current.logs.push(`[${time}] ${message}`);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd ?? ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} exited with ${code}\n${stderr || stdout}`));
      }
    });
  });
}

function parseMultipart(req, jobDir) {
  return new Promise((resolve, reject) => {
    const fields = {};
    const files = {};
    const fileWrites = [];
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        files: 1,
        fileSize: 1024 * 1024 * 1024,
      },
    });

    busboy.on("field", (name, value) => {
      fields[name] = value;
    });
    busboy.on("file", (name, stream, info) => {
      const safeName = path.basename(info.filename || "input-video");
      const ext = path.extname(safeName) || ".mp4";
      const filePath = path.join(jobDir, `upload${ext}`);
      const out = createWriteStream(filePath);
      fileWrites.push(
        new Promise((writeResolve, writeReject) => {
          out.on("finish", () => {
            files[name] = { path: filePath, filename: safeName, mimeType: info.mimeType };
            writeResolve();
          });
          out.on("error", writeReject);
          stream.on("error", writeReject);
        })
      );
      stream.pipe(out);
    });
    busboy.on("error", reject);
    busboy.on("finish", async () => {
      try {
        await Promise.all(fileWrites);
        resolve({ fields, files });
      } catch (error) {
        reject(error);
      }
    });
    req.pipe(busboy);
  });
}

async function probeVideo(inputPath) {
  const { stdout } = await run("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    inputPath,
  ]);
  const data = JSON.parse(stdout);
  const video = data.streams.find((stream) => stream.codec_type === "video");
  if (!video) {
    throw new Error("動画ストリームが見つかりませんでした。");
  }
  const width = Number(video.width);
  const height = Number(video.height);
  const duration = Number(video.duration ?? data.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("動画の長さを取得できませんでした。");
  }
  return {
    width,
    height,
    duration,
    fps: 30,
    hasAudio: data.streams.some((stream) => stream.codec_type === "audio"),
  };
}

async function prepareRenderVideo(inputPath, jobPublicDir) {
  const outputPath = path.join(jobPublicDir, "input.mp4");
  if (path.extname(inputPath).toLowerCase() === ".mp4") {
    await copyFile(inputPath, outputPath);
  } else {
    await run("ffmpeg", [
      "-y",
      "-i",
      inputPath,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      outputPath,
    ]);
  }
  return outputPath;
}

async function extractAudio(inputPath, outputPath) {
  await run("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-b:a",
    "64k",
    outputPath,
  ]);
}

async function transcribeAudio({ audioPath, apiKey, model }) {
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

async function generateComments({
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

async function renderVideo({ inputProps, outputPath }) {
  const entryPoint = path.join(ROOT, "src", "remotion", "index.tsx");
  const serveUrl = await bundle({
    entryPoint,
    publicDir: PUBLIC_DIR,
  });
  const composition = await selectComposition({
    serveUrl,
    id: "NicoCommentVideo",
    inputProps,
  });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: outputPath,
    inputProps,
  });
}

async function runJob(job, payload) {
  const jobDir = path.join(JOBS_DIR, job.id);
  const jobPublicDir = path.join(GENERATED_DIR, job.id);
  const apiKey = payload.fields.apiKey;
  const commentCount = clampNumber(Number(payload.fields.commentCount || 30), 5, 120);
  const commentModel = payload.fields.commentModel || "gpt-5-mini";
  const transcriptionModel = payload.fields.transcriptionModel || "gpt-4o-mini-transcribe";
  const prompt = payload.fields.prompt || "";
  const inputFile = payload.files.video?.path;
  const outputPath = path.join(jobDir, "nico-comment-video.mp4");

  if (!inputFile) throw new Error("動画ファイルが指定されていません。");
  if (!apiKey) throw new Error("画面上の API キーが必要です。");

  updateJob(job.id, { status: "running", stage: "video", progress: 8 });
  logJob(job.id, "動画情報を取得しています。");
  const info = await probeVideo(inputFile);
  if (!info.hasAudio) {
    throw new Error("音声トラックがない動画です。喋っている動画を指定してください。");
  }

  await mkdir(jobPublicDir, { recursive: true });
  logJob(job.id, "レンダリング用の動画を準備しています。");
  await prepareRenderVideo(inputFile, jobPublicDir);

  updateJob(job.id, { stage: "transcription", progress: 24 });
  logJob(job.id, "音声を抽出しています。");
  const audioPath = path.join(jobDir, "speech.mp3");
  await extractAudio(inputFile, audioPath);

  logJob(job.id, "OpenAI で文字起こししています。");
  const transcript = await transcribeAudio({
    audioPath,
    apiKey,
    model: transcriptionModel,
  });
  await writeFile(path.join(jobDir, "transcript.txt"), transcript);
  updateJob(job.id, { transcript, progress: 48 });

  updateJob(job.id, { stage: "comments", progress: 58 });
  logJob(job.id, "コメントを生成しています。");
  const comments = await generateComments({
    apiKey,
    model: commentModel,
    prompt,
    transcript,
    duration: info.duration,
    commentCount,
  });
  const durationInFrames = Math.ceil(info.duration * info.fps);
  const sanitizedComments = comments.map((comment, index) => ({
    ...comment,
    startFrame: Math.min(comment.startFrame, Math.max(0, durationInFrames - 30)),
    laneIndex: ((comment.laneIndex % 7) + 7) % 7,
  }));
  await writeFile(
    path.join(jobDir, "comments.json"),
    JSON.stringify(sanitizedComments, null, 2)
  );
  updateJob(job.id, { comments: sanitizedComments, progress: 72 });

  updateJob(job.id, { stage: "render", progress: 80 });
  logJob(job.id, "Remotion で動画を書き出しています。");
  const inputProps = {
    videoFile: `generated/${job.id}/input.mp4`,
    durationInFrames,
    fps: info.fps,
    width: info.width,
    height: info.height,
    comments: sanitizedComments,
  };
  await writeFile(path.join(jobDir, "render-props.json"), JSON.stringify(inputProps, null, 2));
  await renderVideo({ inputProps, outputPath });

  const outputStats = await stat(outputPath);
  logJob(job.id, `完了しました。出力サイズ: ${(outputStats.size / 1024 / 1024).toFixed(1)} MB`);
  updateJob(job.id, {
    status: "done",
    stage: "done",
    progress: 100,
    outputUrl: `/api/jobs/${job.id}/video`,
  });
}

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

async function handleApi(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "POST" && url.pathname === "/api/jobs") {
    const job = createJob();
    const jobDir = path.join(JOBS_DIR, job.id);
    await mkdir(jobDir, { recursive: true });
    try {
      const payload = await parseMultipart(req, jobDir);
      sendJson(res, 202, job);
      runJob(job, payload).catch((error) => {
        logJob(job.id, error.message);
        updateJob(job.id, {
          status: "failed",
          stage: "failed",
          progress: 100,
          error: error.message,
        });
      });
    } catch (error) {
      jobs.delete(job.id);
      await rm(jobDir, { recursive: true, force: true });
      sendError(res, 400, error.message);
    }
    return true;
  }

  const jobMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)$/);
  if (req.method === "GET" && jobMatch) {
    const job = jobs.get(jobMatch[1]);
    if (!job) sendError(res, 404, "job not found");
    else sendJson(res, 200, job);
    return true;
  }

  const videoMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)\/video$/);
  if (req.method === "GET" && videoMatch) {
    const videoPath = path.join(JOBS_DIR, videoMatch[1], "nico-comment-video.mp4");
    if (!existsSync(videoPath)) {
      sendError(res, 404, "video not found");
      return true;
    }
    const stats = await stat(videoPath);
    res.writeHead(200, {
      "content-type": "video/mp4",
      "content-length": stats.size,
      "accept-ranges": "bytes",
    });
    createReadStream(videoPath).pipe(res);
    return true;
  }

  return false;
}

const { createServer: createViteServer } = await import("vite");
const vite = await createViteServer({
  root: ROOT,
  server: { middlewareMode: true },
  appType: "spa",
});

const server = createServer(async (req, res) => {
  try {
    if (req.url?.startsWith("/api/")) {
      const handled = await handleApi(req, res);
      if (!handled) sendError(res, 404, "not found");
      return;
    }

    vite.middlewares(req, res);
  } catch (error) {
    sendError(res, 500, error.message);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`ニコニコ風コメントスタジオ: http://127.0.0.1:${PORT}`);
});

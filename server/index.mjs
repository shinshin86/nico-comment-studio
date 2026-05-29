import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import {
  mkdir,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Busboy from "busboy";
import { createCommentedVideo, clampNumber } from "../src/core/pipeline.mjs";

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
  if (!apiKey) throw new Error("OpenAI API キーが必要です。");

  updateJob(job.id, { status: "running", stage: "video", progress: 0 });
  await mkdir(jobPublicDir, { recursive: true });
  const result = await createCommentedVideo({
    rootDir: ROOT,
    workDir: JOBS_DIR,
    publicDir: PUBLIC_DIR,
    jobId: job.id,
    inputPath: inputFile,
    outputPath,
    apiKey,
    prompt,
    commentCount,
    commentModel,
    transcriptionModel,
    onProgress: ({ stage, progress, message }) => {
      updateJob(job.id, { status: "running", stage, progress });
      logJob(job.id, message);
    },
  });

  updateJob(job.id, {
    status: "done",
    stage: "done",
    progress: 100,
    transcript: result.transcript,
    comments: result.comments,
    outputUrl: `/api/jobs/${job.id}/video`,
  });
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

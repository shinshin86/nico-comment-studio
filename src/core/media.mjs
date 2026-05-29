import { copyFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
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

export async function probeVideo(inputPath, rootDir) {
  const { stdout } = await run(
    "ffprobe",
    [
      "-v",
      "quiet",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      inputPath,
    ],
    { cwd: rootDir }
  );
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

export async function prepareRenderVideo(inputPath, outputPath, rootDir) {
  if (path.extname(inputPath).toLowerCase() === ".mp4") {
    await copyFile(inputPath, outputPath);
  } else {
    await run(
      "ffmpeg",
      [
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
      ],
      { cwd: rootDir }
    );
  }
}

export async function extractAudio(inputPath, outputPath, rootDir) {
  await run(
    "ffmpeg",
    [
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
    ],
    { cwd: rootDir }
  );
}

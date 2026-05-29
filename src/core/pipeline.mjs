import { randomUUID } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractAudio, prepareRenderVideo, probeVideo } from "./media.mjs";
import { generateComments, transcribeAudio } from "./openai.mjs";
import { renderVideo } from "./remotion-render.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..", "..");

export function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export async function createCommentedVideo({
  inputPath,
  outputPath,
  apiKey,
  prompt = "",
  commentCount = 30,
  commentModel = "gpt-5-mini",
  transcriptionModel = "gpt-4o-mini-transcribe",
  rootDir = DEFAULT_ROOT,
  workDir = path.join(rootDir, "work", "jobs"),
  publicDir = path.join(rootDir, "public"),
  jobId = randomUUID(),
  onProgress,
}) {
  if (!inputPath) throw new Error("動画ファイルが指定されていません。");
  if (!apiKey) throw new Error("OpenAI API キーが必要です。");

  const jobDir = path.join(workDir, jobId);
  const generatedDir = path.join(publicDir, "generated", jobId);
  const finalOutputPath = outputPath ?? path.join(jobDir, "nico-comment-video.mp4");
  const normalizedCommentCount = clampNumber(Number(commentCount || 30), 5, 120);

  await mkdir(jobDir, { recursive: true });
  await mkdir(generatedDir, { recursive: true });

  onProgress?.({ stage: "video", progress: 8, message: "動画情報を取得しています。" });
  const info = await probeVideo(inputPath, rootDir);
  if (!info.hasAudio) {
    throw new Error("音声トラックがない動画です。喋っている動画を指定してください。");
  }

  onProgress?.({ stage: "video", progress: 16, message: "レンダリング用の動画を準備しています。" });
  await prepareRenderVideo(inputPath, path.join(generatedDir, "input.mp4"), rootDir);

  onProgress?.({ stage: "transcription", progress: 24, message: "音声を抽出しています。" });
  const audioPath = path.join(jobDir, "speech.mp3");
  await extractAudio(inputPath, audioPath, rootDir);

  onProgress?.({ stage: "transcription", progress: 36, message: "OpenAI で文字起こししています。" });
  const transcript = await transcribeAudio({
    audioPath,
    apiKey,
    model: transcriptionModel,
  });
  const transcriptPath = path.join(jobDir, "transcript.txt");
  await writeFile(transcriptPath, transcript);

  onProgress?.({ stage: "comments", progress: 58, message: "コメントを生成しています。" });
  const comments = await generateComments({
    apiKey,
    model: commentModel,
    prompt,
    transcript,
    duration: info.duration,
    commentCount: normalizedCommentCount,
  });
  const durationInFrames = Math.ceil(info.duration * info.fps);
  const sanitizedComments = comments.map((comment) => ({
    ...comment,
    startFrame: Math.min(comment.startFrame, Math.max(0, durationInFrames - 30)),
    laneIndex: ((comment.laneIndex % 7) + 7) % 7,
  }));
  const commentsPath = path.join(jobDir, "comments.json");
  await writeFile(commentsPath, JSON.stringify(sanitizedComments, null, 2));

  onProgress?.({ stage: "render", progress: 80, message: "Remotion で動画を書き出しています。" });
  const inputProps = {
    videoFile: `generated/${jobId}/input.mp4`,
    durationInFrames,
    fps: info.fps,
    width: info.width,
    height: info.height,
    comments: sanitizedComments,
  };
  const renderPropsPath = path.join(jobDir, "render-props.json");
  await writeFile(renderPropsPath, JSON.stringify(inputProps, null, 2));
  await mkdir(path.dirname(finalOutputPath), { recursive: true });
  await renderVideo({ rootDir, publicDir, inputProps, outputPath: finalOutputPath });

  const outputStats = await stat(finalOutputPath);
  onProgress?.({
    stage: "done",
    progress: 100,
    message: `完了しました。出力サイズ: ${(outputStats.size / 1024 / 1024).toFixed(1)} MB`,
  });

  return {
    jobId,
    outputPath: finalOutputPath,
    transcriptPath,
    commentsPath,
    renderPropsPath,
    transcript,
    comments: sanitizedComments,
  };
}

#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCommentedVideo, clampNumber } from "../src/core/pipeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const HELP = `Nico-style Comment Studio CLI

Usage:
  nico-comment-studio render --input <video> --output <mp4> [options]

Options:
  -i, --input <path>                 Input talking video
  -o, --output <path>                Output MP4 path
  --api-key <key>                    OpenAI API key. Defaults to OPENAI_API_KEY
  --prompt <text>                    Comment generation prompt
  --prompt-file <path>               Read the prompt from a text file
  --comment-count <number>           Number of comments, 5-120. Default: 30
  --comment-model <model>            Comment model. Default: gpt-5-mini
  --transcription-model <model>      Speech-to-text model. Default: gpt-4o-mini-transcribe
  --work-dir <path>                  Directory for intermediate files
  --json                             Print the final result as JSON
  -h, --help                         Show this help
`;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command };
  if (command === "-h" || command === "--help") {
    return { help: true };
  }
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    const readValue = () => {
      const value = rest[index + 1];
      if (!value || value.startsWith("-")) {
        throw new Error(`${arg} requires a value.`);
      }
      index += 1;
      return value;
    };

    switch (arg) {
      case "-i":
      case "--input":
        options.input = readValue();
        break;
      case "-o":
      case "--output":
        options.output = readValue();
        break;
      case "--api-key":
        options.apiKey = readValue();
        break;
      case "--prompt":
        options.prompt = readValue();
        break;
      case "--prompt-file":
        options.promptFile = readValue();
        break;
      case "--comment-count":
        options.commentCount = readValue();
        break;
      case "--comment-model":
        options.commentModel = readValue();
        break;
      case "--transcription-model":
        options.transcriptionModel = readValue();
        break;
      case "--work-dir":
        options.workDir = readValue();
        break;
      case "--json":
        options.json = true;
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function toAbsolutePath(value) {
  return path.resolve(process.cwd(), value);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || !options.command) {
    console.log(HELP);
    return;
  }
  if (options.command !== "render") {
    throw new Error(`Unknown command: ${options.command}`);
  }
  if (!options.input) throw new Error("--input is required.");
  if (!options.output) throw new Error("--output is required.");

  const prompt = options.promptFile
    ? await readFile(toAbsolutePath(options.promptFile), "utf8")
    : options.prompt ?? "";
  const workDir = options.workDir
    ? toAbsolutePath(options.workDir)
    : path.join(process.cwd(), "work", "jobs");
  const result = await createCommentedVideo({
    rootDir: ROOT,
    inputPath: toAbsolutePath(options.input),
    outputPath: toAbsolutePath(options.output),
    apiKey: options.apiKey ?? process.env.OPENAI_API_KEY,
    prompt,
    commentCount: clampNumber(Number(options.commentCount ?? 30), 5, 120),
    commentModel: options.commentModel,
    transcriptionModel: options.transcriptionModel,
    workDir,
    publicDir: path.join(workDir, "public"),
    onProgress: options.json
      ? undefined
      : ({ progress, message }) => {
          console.log(`[${String(progress).padStart(3, " ")}%] ${message}`);
        },
  });

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          output: result.outputPath,
          transcript: result.transcriptPath,
          comments: result.commentsPath,
          renderProps: result.renderPropsPath,
        },
        null,
        2
      )
    );
  } else {
    console.log(`Output: ${result.outputPath}`);
    console.log(`Transcript: ${result.transcriptPath}`);
    console.log(`Comments: ${result.commentsPath}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

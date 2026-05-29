# Nico-style Comment Studio

English | [日本語](README.ja.md)

A local Web UI and CLI that take a talking video, transcribe it with the OpenAI API, generate short viewer-style comments, and render an MP4 with Nico Nico Douga-style flowing comments using Remotion.

It works with existing videos directly, without requiring speech synthesis or additional visual assets.

## Requirements

- Node.js 22+
- ffmpeg / ffprobe
- OpenAI API key

## Getting Started

For development:

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:4173` in your browser.

`npm run dev` starts the local server and Web UI.

Enter your OpenAI API key in the Web UI.

## CLI

The CLI reads the API key from the `OPENAI_API_KEY` environment variable, so automation tools can run it without passing the key as a command argument:

```bash
export OPENAI_API_KEY=sk-...
npm run cli -- render \
  --input ./talk.mp4 \
  --output ./nico-comment-video.mp4 \
  --prompt-file ./prompt.txt \
  --comment-count 30 \
  --json
```

When installed as a package, the same command is available as `nico-comment-studio`:

```bash
nico-comment-studio render \
  --input ./talk.mp4 \
  --output ./nico-comment-video.mp4
```

Useful options:

- `--prompt-file <path>`: read the comment prompt from a text file
- `--comment-model <model>`: default is `gpt-5-mini`
- `--transcription-model <model>`: default is `gpt-4o-mini-transcribe`
- `--json`: print output paths as JSON for automation

## Workflow

1. Upload a video file or pass one to the CLI.
2. Read duration and resolution with `ffprobe`.
3. Extract audio with `ffmpeg`.
4. Transcribe speech with the OpenAI Speech-to-text API.
5. Generate comment JSON with the OpenAI Responses API.
6. Render the commented video with Remotion.

The Web UI output is saved to `work/jobs/<job-id>/nico-comment-video.mp4` and can be previewed in the Web UI. The CLI writes to the path passed with `--output`.

## Main Files

- `server/index.mjs`: Local web server and Web UI API
- `bin/nico-comment-studio.mjs`: CLI entry point
- `src/core/`: Shared video processing, OpenAI calls, ffmpeg, and Remotion rendering
- `src/client/`: Web UI
- `src/remotion/`: Remotion composition for video rendering
- `src/shared/types.ts`: Types shared by the UI and Remotion code

## Notes

- The default comment generation model is `gpt-5-mini`. You can change it in the Web UI.
- The default transcription model is `gpt-4o-mini-transcribe`.
- Long or large videos can take longer because both OpenAI API processing and Remotion rendering are involved.

## License

This project's source code is licensed under the MIT License. See `LICENSE` for details.

This tool uses Remotion. Remotion has its own license terms, so users should also review the Remotion license.

## Acknowledgements

This project was inspired by the Remotion-based video generation workflow in [nyanko3141592/remotion-voicevox-template](https://github.com/nyanko3141592/remotion-voicevox-template).

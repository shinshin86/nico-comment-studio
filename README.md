# Nico-style Comment Studio

English | [日本語](README.ja.md)

A local Web UI that uploads a talking video, transcribes it with the OpenAI API, generates short viewer-style comments, and renders an MP4 with Nico Nico Douga-style flowing comments using Remotion.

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

## Workflow

1. Upload a video file.
2. Read duration and resolution with `ffprobe`.
3. Extract audio with `ffmpeg`.
4. Transcribe speech with the OpenAI Speech-to-text API.
5. Generate comment JSON with the OpenAI Responses API.
6. Render the commented video with Remotion.

The output is saved to `work/jobs/<job-id>/nico-comment-video.mp4` and can be previewed in the Web UI.

## Main Files

- `server/index.mjs`: Local web server, OpenAI calls, ffmpeg, and Remotion rendering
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

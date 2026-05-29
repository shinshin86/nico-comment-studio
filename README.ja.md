# ニコニコ風コメントスタジオ

[English](README.md) | 日本語

喋っている動画から、OpenAI API で文字起こしとコメント生成を行い、Remotion でニコニコ動画風の流れるコメントを重ねた MP4 を作るローカル WebUI / CLI です。

音声合成や追加素材を用意しなくても、既存の動画にそのままコメントを重ねられます。

## 必要なもの

- Node.js 22+
- ffmpeg / ffprobe
- OpenAI API key

## 起動

開発用に起動する場合:

```bash
npm install
npm run dev
```

ブラウザで `http://127.0.0.1:4173` を開きます。

`npm run dev` でローカルサーバーと WebUI が起動します。

OpenAI API キーは WebUI 上で入力します。

## CLI

CLI は `OPENAI_API_KEY` 環境変数から API キーを読み取ります。AI エージェントなどから実行する場合は、コマンド引数にキーを渡さず、事前に環境変数として設定しておく使い方ができます。

```bash
export OPENAI_API_KEY=sk-...
npm run cli -- render \
  --input ./talk.mp4 \
  --output ./nico-comment-video.mp4 \
  --prompt-file ./prompt.txt \
  --comment-count 30 \
  --json
```

パッケージとして利用する場合は `nico-comment-studio` コマンドで実行できます。

```bash
nico-comment-studio render \
  --input ./talk.mp4 \
  --output ./nico-comment-video.mp4
```

主なオプション:

- `--prompt-file <path>`: コメント用プロンプトをテキストファイルから読み込む
- `--comment-model <model>`: デフォルトは `gpt-5-mini`
- `--transcription-model <model>`: デフォルトは `gpt-4o-mini-transcribe`
- `--json`: 自動化向けに出力ファイルのパスを JSON で表示する

## 処理の流れ

1. 動画ファイルをアップロード、または CLI に指定
2. `ffprobe` で尺と解像度を取得
3. `ffmpeg` で音声を抽出
4. OpenAI Speech-to-text API で文字起こし
5. OpenAI Responses API でコメント JSON を生成
6. Remotion でコメント付き動画をレンダリング

WebUI の出力は `work/jobs/<job-id>/nico-comment-video.mp4` に保存され、WebUI 上でプレビューできます。CLI の出力先は `--output` で指定します。

## 主なファイル

- `server/index.mjs`: ローカル Web サーバーと WebUI API
- `bin/nico-comment-studio.mjs`: CLI エントリーポイント
- `src/core/`: 動画処理、OpenAI 呼び出し、ffmpeg、Remotion render の共通処理
- `src/client/`: WebUI
- `src/remotion/`: 動画合成用の Remotion composition
- `src/shared/types.ts`: UI と Remotion で共有する型

## メモ

- デフォルトのコメント生成モデルは `gpt-5-mini` です。画面上で変更できます。
- デフォルトの文字起こしモデルは `gpt-4o-mini-transcribe` です。
- 長尺・大容量動画では OpenAI API と Remotion render の時間が長くなります。

## ライセンスについて

このプロジェクト自体のソースコードは MIT License です。詳細は `LICENSE` を確認してください。

このツールは Remotion を利用しています。Remotion には独自のライセンス条件があるため、利用者は Remotion のライセンスも確認してください。

## Acknowledgements

このプロジェクトは、[nyanko3141592/remotion-voicevox-template](https://github.com/nyanko3141592/remotion-voicevox-template) の Remotion を使った動画生成ワークフローから着想を得ています。

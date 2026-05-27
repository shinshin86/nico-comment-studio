# ニコニコ風コメントスタジオ

[English](README.md) | 日本語

喋っている動画をアップロードし、OpenAI API で文字起こしとコメント生成を行い、Remotion でニコニコ動画風の流れるコメントを重ねた MP4 を作るローカル WebUI です。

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

## 処理の流れ

1. 動画ファイルをアップロード
2. `ffprobe` で尺と解像度を取得
3. `ffmpeg` で音声を抽出
4. OpenAI Speech-to-text API で文字起こし
5. OpenAI Responses API でコメント JSON を生成
6. Remotion でコメント付き動画をレンダリング

出力は `work/jobs/<job-id>/nico-comment-video.mp4` に保存され、WebUI 上でプレビューできます。

## 主なファイル

- `server/index.mjs`: ローカル Web サーバー、OpenAI 呼び出し、ffmpeg、Remotion render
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

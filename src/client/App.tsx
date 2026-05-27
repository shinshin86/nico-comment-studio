import { FormEvent, useEffect, useMemo, useState } from "react";
import { JobSnapshot } from "../shared/types";

const defaultPrompt =
  "短くテンポよく、発話内容への共感と軽いツッコミを混ぜる。かわいい・草・わかる系に偏りすぎず、動画全体に散らす。";

const commentModelOptions = [
  { value: "gpt-5.5", label: "GPT-5.5" },
  { value: "gpt-5.4", label: "GPT-5.4" },
  { value: "gpt-5.4-mini", label: "GPT-5.4 mini" },
  { value: "gpt-5-mini", label: "GPT-5 mini" },
  { value: "gpt-5-nano", label: "GPT-5 nano" },
  { value: "gpt-5.2", label: "GPT-5.2" },
  { value: "gpt-4.1", label: "GPT-4.1" },
  { value: "gpt-4.1-mini", label: "GPT-4.1 mini" },
  { value: "gpt-4.1-nano", label: "GPT-4.1 nano" },
  { value: "gpt-4o", label: "GPT-4o" },
  { value: "gpt-4o-mini", label: "GPT-4o mini" },
];

const transcriptionModelOptions = [
  { value: "gpt-4o-mini-transcribe", label: "GPT-4o mini Transcribe" },
  { value: "gpt-4o-transcribe", label: "GPT-4o Transcribe" },
  { value: "gpt-4o-transcribe-diarize", label: "GPT-4o Transcribe Diarize" },
  { value: "whisper-1", label: "Whisper" },
];

export const App: React.FC = () => {
  const [video, setVideo] = useState<File | null>(null);
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [apiKey, setApiKey] = useState("");
  const [commentCount, setCommentCount] = useState(30);
  const [commentModel, setCommentModel] = useState("gpt-5-mini");
  const [transcriptionModel, setTranscriptionModel] = useState("gpt-4o-mini-transcribe");
  const [job, setJob] = useState<JobSnapshot | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const canSubmit = video && !isSubmitting && job?.status !== "running";

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;
    const timer = window.setInterval(async () => {
      const next = await fetch(`/api/jobs/${job.id}`).then((res) => res.json());
      setJob(next);
    }, 1300);
    return () => window.clearInterval(timer);
  }, [job]);

  const stageLabel = useMemo(() => {
    switch (job?.stage) {
      case "video":
        return "動画を確認中";
      case "transcription":
        return "文字起こし中";
      case "comments":
        return "コメント生成中";
      case "render":
        return "レンダリング中";
      case "done":
        return "完了";
      case "failed":
        return "失敗";
      default:
        return "待機中";
    }
  }, [job?.stage]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!video) return;
    setIsSubmitting(true);
    setJob(null);
    try {
      const form = new FormData();
      form.append("video", video);
      form.append("prompt", prompt);
      form.append("apiKey", apiKey);
      form.append("commentCount", String(commentCount));
      form.append("commentModel", commentModel);
      form.append("transcriptionModel", transcriptionModel);
      const response = await fetch("/api/jobs", {
        method: "POST",
        body: form,
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "ジョブ作成に失敗しました。");
      }
      setJob(payload);
    } catch (error) {
      setJob({
        id: "local-error",
        status: "failed",
        stage: "failed",
        progress: 100,
        logs: [],
        error: error instanceof Error ? error.message : String(error),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app">
      <section className="workspace">
        <header className="topbar">
          <div>
            <h1>ニコニコ風コメントスタジオ</h1>
            <p>喋っている動画から、流れるコメント付き MP4 を生成します。</p>
          </div>
          <div className={`status status-${job?.status ?? "idle"}`}>{stageLabel}</div>
        </header>

        <form className="editor" onSubmit={submit}>
          <div className="field file-field">
            <label htmlFor="video">動画</label>
            <input
              id="video"
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*"
              onChange={(event) => setVideo(event.target.files?.[0] ?? null)}
            />
            {video && (
              <div className="file-meta">
                {video.name} / {(video.size / 1024 / 1024).toFixed(1)} MB
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="prompt">コメント用プロンプト</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={7}
            />
          </div>

          <div className="grid">
            <div className="field">
              <label htmlFor="apiKey">OpenAI API Key</label>
              <input
                id="apiKey"
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="sk-..."
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="count">コメント数</label>
              <input
                id="count"
                type="number"
                min={5}
                max={120}
                value={commentCount}
                onChange={(event) => setCommentCount(Number(event.target.value))}
              />
            </div>
          </div>

          <div className="grid">
            <div className="field">
              <label htmlFor="commentModel">コメント生成モデル</label>
              <select
                id="commentModel"
                value={commentModel}
                onChange={(event) => setCommentModel(event.target.value)}
              >
                {commentModelOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="transcriptionModel">文字起こしモデル</label>
              <select
                id="transcriptionModel"
                value={transcriptionModel}
                onChange={(event) => setTranscriptionModel(event.target.value)}
              >
                {transcriptionModelOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button className="primary" type="submit" disabled={!canSubmit}>
            {isSubmitting || job?.status === "running" ? "生成中" : "生成"}
          </button>
        </form>
      </section>

      <aside className="side">
        <section className="panel">
          <div className="panel-head">
            <h2>進捗</h2>
            <span>{job?.progress ?? 0}%</span>
          </div>
          <div className="progress">
            <div style={{ width: `${job?.progress ?? 0}%` }} />
          </div>
          {job?.error && <div className="error">{job.error}</div>}
          <div className="logs">
            {(job?.logs.length ? job.logs : ["動画を選んで生成してください。"]).map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        </section>

        {job?.outputUrl && (
          <section className="panel">
            <div className="panel-head">
              <h2>出力</h2>
              <a href={job.outputUrl} download>
                ダウンロード
              </a>
            </div>
            <video src={job.outputUrl} controls playsInline />
          </section>
        )}

        {job?.comments && (
          <section className="panel">
            <div className="panel-head">
              <h2>コメント</h2>
              <span>{job.comments.length}</span>
            </div>
            <div className="comments">
              {job.comments.map((comment, index) => (
                <div key={`${comment.startFrame}-${index}`}>
                  <span>{(comment.startFrame / 30).toFixed(1)}s</span>
                  {comment.text}
                </div>
              ))}
            </div>
          </section>
        )}

        {job?.transcript && (
          <section className="panel">
            <div className="panel-head">
              <h2>文字起こし</h2>
            </div>
            <p className="transcript">{job.transcript}</p>
          </section>
        )}
      </aside>
    </main>
  );
};

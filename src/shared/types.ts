export type JobStatus = "queued" | "running" | "done" | "failed";

export interface NicoComment {
  text: string;
  startFrame: number;
  laneIndex: number;
}

export interface RenderInputProps {
  videoFile: string;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  comments: NicoComment[];
}

export interface JobSnapshot {
  id: string;
  status: JobStatus;
  stage: string;
  progress: number;
  logs: string[];
  outputUrl?: string;
  error?: string;
  transcript?: string;
  comments?: NicoComment[];
  createdAt: string;
}

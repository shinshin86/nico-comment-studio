import { AbsoluteFill, Sequence, Video, staticFile } from "remotion";
import { FlowingComment } from "./components/FlowingComment";
import { RenderInputProps } from "../shared/types";

const COMMENT_FLOW_FRAMES = 96;

export const NicoCommentVideo: React.FC<RenderInputProps> = ({
  videoFile,
  comments,
  width,
  height,
}) => {
  const fontSize = Math.max(28, Math.round(Math.min(width, height) / 18));

  return (
    <AbsoluteFill style={{ backgroundColor: "#050505", overflow: "hidden" }}>
      <Video
        src={staticFile(videoFile)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
      {comments.map((comment, index) => (
        <Sequence
          key={`${comment.startFrame}-${index}`}
          from={comment.startFrame}
          durationInFrames={COMMENT_FLOW_FRAMES}
        >
          <FlowingComment
            text={comment.text}
            laneIndex={comment.laneIndex}
            laneCount={7}
            fontSize={fontSize}
            durationInFrames={COMMENT_FLOW_FRAMES}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

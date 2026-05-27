import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";

interface FlowingCommentProps {
  text: string;
  laneIndex: number;
  laneCount: number;
  fontSize: number;
  durationInFrames: number;
}

export const FlowingComment: React.FC<FlowingCommentProps> = ({
  text,
  laneIndex,
  laneCount,
  fontSize,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const textWidth = Math.max(fontSize * 2, text.length * fontSize * 0.78);
  const laneHeight = Math.min(height * 0.5, fontSize * (laneCount + 1));
  const topOffset = Math.round(height * 0.04);
  const y = topOffset + ((laneIndex % laneCount) / laneCount) * laneHeight;
  const x = interpolate(frame, [0, durationInFrames], [width + 24, -textWidth - 24], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(
    frame,
    [0, 5, durationInFrames - 8, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <div
      style={{
        position: "absolute",
        top: y,
        left: 0,
        transform: `translateX(${x}px)`,
        whiteSpace: "nowrap",
        fontSize,
        lineHeight: 1,
        fontWeight: 900,
        fontFamily:
          '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif',
        letterSpacing: 0,
        color: "#fff",
        opacity,
        textShadow:
          "2px 2px 0 #111, -2px 2px 0 #111, 2px -2px 0 #111, -2px -2px 0 #111, 0 3px 0 #111, 3px 0 0 #111",
      }}
    >
      {text}
    </div>
  );
};

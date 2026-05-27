import { Composition, registerRoot } from "remotion";
import { NicoCommentVideo } from "./NicoCommentVideo";
import { RenderInputProps } from "../shared/types";

const fallbackProps: RenderInputProps = {
  videoFile: "generated/demo/input.mp4",
  durationInFrames: 300,
  fps: 30,
  width: 1080,
  height: 1920,
  comments: [],
};

const Root: React.FC = () => {
  return (
    <Composition
      id="NicoCommentVideo"
      component={NicoCommentVideo as unknown as React.FC<Record<string, unknown>>}
      defaultProps={fallbackProps}
      durationInFrames={fallbackProps.durationInFrames}
      fps={fallbackProps.fps}
      width={fallbackProps.width}
      height={fallbackProps.height}
      calculateMetadata={({ props }) => {
        const typedProps = props as unknown as RenderInputProps;
        return {
          durationInFrames: typedProps.durationInFrames,
          fps: typedProps.fps,
          width: typedProps.width,
          height: typedProps.height,
        };
      }}
    />
  );
};

registerRoot(Root);

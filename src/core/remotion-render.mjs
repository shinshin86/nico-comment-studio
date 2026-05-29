import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

export async function renderVideo({ rootDir, publicDir, inputProps, outputPath }) {
  const entryPoint = path.join(rootDir, "src", "remotion", "index.tsx");
  const serveUrl = await bundle({
    entryPoint,
    publicDir,
  });
  const composition = await selectComposition({
    serveUrl,
    id: "NicoCommentVideo",
    inputProps,
  });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: outputPath,
    inputProps,
  });
}

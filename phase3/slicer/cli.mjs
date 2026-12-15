import { DEFAULT_SPEC } from "../../phase1/app/src/model.ts";
import { sliceClicker, sliceCube } from "./engine.mjs";
import { PROFILE, SliceError } from "./profiles.mjs";

// Only known jobs. No file path, executable, extra CLI switches, or printer address.
const [kind, data, ...rest] = process.argv.slice(2);
const cancel = new AbortController();
process.once("SIGINT", () => cancel.abort());
try {
  if (rest.length || !["clicker","cube"].includes(kind) ||
      (kind === "cube" && data !== undefined) || (data && Buffer.byteLength(data) > 2048)) {
    throw new SliceError("BAD_REQUEST");
  }
  const result = kind === "cube" ? await sliceCube(cancel.signal) :
    await sliceClicker({profile:PROFILE,spec:data === undefined ? DEFAULT_SPEC : JSON.parse(data)},cancel.signal);
  const {preview,...summary} = result;
  console.log(JSON.stringify({...summary,sampledLayers:preview.length},null,2));
} catch (e) {
  const err = e instanceof SliceError ? e : new SliceError("BAD_REQUEST");
  console.error(err.code + ": " + err.message);
  if (kind === "cube" && err.code === "BAD_REQUEST") console.error("Chạy python3 tools/phase0/cube.py trước.");
  process.exitCode = 1;
}

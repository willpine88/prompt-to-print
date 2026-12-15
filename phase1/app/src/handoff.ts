import { createHash } from "crypto";

// Only jobs from the current slicer result. A geometry-only 3MF is not a job.
export type HandoffJob = Readonly<{
  kind: "sliced";
  verified: true;
  filename: string;
  path: string;
  sha256: string;
  layers: number;
  plate: 1;
  profile: "Bambu Lab A2L 0.4 nozzle";
  process: "0.20mm Standard @BBL A2L";
  material: "Bambu PLA Basic @BBL A2L 0.4 nozzle";
}>;

export function reviewJob(job: HandoffJob | null, home: string): HandoffJob | null {
  if (!job || job.kind !== "sliced" || job.verified !== true || job.plate !== 1 ||
      job.profile !== "Bambu Lab A2L 0.4 nozzle" || job.process !== "0.20mm Standard @BBL A2L" ||
      job.material !== "Bambu PLA Basic @BBL A2L 0.4 nozzle" ||
      !Number.isSafeInteger(job.layers) || job.layers < 1 || job.layers > 10_000 ||
      typeof job.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(job.sha256) ||
      typeof job.filename !== "string" || !/^ptp-[0-9a-f]{32}\.gcode\.3mf$/.test(job.filename)) return null;

  // Build a native path from the OS home, not an arbitrary URI or path supplied
  // by a service. Never follow a UNC/network, drive-relative or traversal path.
  if (typeof home !== "string" || /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(home)) return null;
  const windows = /^[a-z]:\\/i.test(home);
  if (!windows && !/^\/[^/]/.test(home)) return null;
  const sep = windows ? "\\" : "/";
  if (home.includes(windows ? "/" : "\\") ||
      home.split(sep).slice(1).some(p => !p || p === "." || p === ".." || p.includes(":"))) return null;
  const path = [home, "PromptToPrint", "slices", job.filename].join(sep);
  if (path !== job.path || path.length > 4096) return null;
  return Object.freeze({
    kind: job.kind, verified: job.verified, filename: job.filename, path,
    sha256: job.sha256, profile: job.profile, process: job.process, material: job.material,
    layers: job.layers, plate: job.plate,
  });
}

export type HandoffStatus = "stale" | "invalid" | "copied" | "requested" | "failed";

type Read = (path: string) => Promise<Uint8Array>;
type Current = () => HandoffJob | null;

function matches(ticket: HandoffJob, current: Current, home: string) {
  const next = reviewJob(current(), home);
  return !!next && next.path === ticket.path && next.sha256 === ticket.sha256 &&
    next.layers === ticket.layers && next.filename === ticket.filename;
}

export async function verifyPackage(
  ticket: HandoffJob, current: Current, home: string, readFile: Read,
): Promise<"valid" | "invalid" | "stale"> {
  if (!reviewJob(ticket, home) || !matches(ticket, current, home)) return "stale";
  try {
    // NSH itself enforces the 64 MiB read cap. Read by the sandbox alias,
    // never an arbitrary absolute path supplied by the worker.
    const bytes = await readFile("${homeDir}/PromptToPrint/slices/" + ticket.filename);
    if (!matches(ticket, current, home)) return "stale";
    if (!bytes.length || bytes.length > 64 * 1024 * 1024 ||
        createHash("sha256").update(bytes).digest("hex") !== ticket.sha256) return "invalid";
    return "valid";
  } catch { return "invalid"; }
}

// The only output is a plain local file path, never an executable command, URI
// or print request. The desktop must re-check the displayed ticket on each copy.
export async function copyReviewPath(
  ticket: HandoffJob, current: Current, home: string, readFile: Read,
  writeText: (path: string) => Promise<"written" | "requested" | "failed">,
): Promise<HandoffStatus> {
  const state = await verifyPackage(ticket, current, home, readFile);
  if (state !== "valid") return state;
  if (!matches(ticket, current, home)) return "stale";
  try {
    const outcome = await writeText(ticket.path);
    return outcome === "written" ? "copied" : outcome === "requested" ? "requested" : "failed";
  } catch { return "failed"; }
}

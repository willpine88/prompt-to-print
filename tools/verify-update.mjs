// Independent publisher check. The installed app uses native NSH verification.
// NSH v0.9.0 domain separation: crates/nsh-updater/src/lib.rs, CONTEXT + framed().
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicKey, verify } from "node:crypto";
const [publicFile, dir] = process.argv.slice(2);
const key = createPublicKey({ format: "jwk", key: {
  kty: "OKP", crv: "Ed25519",
  x: Buffer.from(readFileSync(publicFile, "utf8").trim(), "base64").toString("base64url"),
} });
const framed = Buffer.concat([Buffer.from("nsh-updater-manifest\0"), readFileSync(join(dir, "latest.json"))]);
const signature = Buffer.from(readFileSync(join(dir, "latest.json.sig"), "utf8").trim(), "base64");
if (!verify(null, framed, key, signature)) throw new Error("Invalid NSH manifest signature");

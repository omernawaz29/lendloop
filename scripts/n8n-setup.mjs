// Imports the credentials and workflows into n8n and publishes them.
// Safe to run again: fixed IDs mean everything is updated in place.
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureEnvFile, ensureSecrets, read, ROOT, run } from "./env.mjs";

ensureEnvFile();
ensureSecrets("WEBHOOK_SIGNING_SECRET", "CALLBACK_SIGNING_SECRET");

const REMOTE = "/tmp/lendloop";
const OPS_PLACEHOLDER = "ops@lendloop.test";
const WORKFLOWS = join(ROOT, "n8n", "workflows");

const credential = (id, name, type, data) => ({ id, name, type, data });
const credentials = [
  credential("lendloopVerify01", "LendLoop webhook secret", "crypto", {
    hmacSecret: read("WEBHOOK_SIGNING_SECRET"),
  }),
  credential("lendloopCallbk01", "LendLoop callback secret", "crypto", {
    hmacSecret: read("CALLBACK_SIGNING_SECRET"),
  }),
  // The local Mailpit inbox. A real SMTP server is a change here only.
  credential("lendloopSmtp0001", "LendLoop SMTP", "smtp", {
    host: "mailpit",
    port: 1025,
    user: "",
    password: "",
    secure: false,
    disableStartTls: true,
  }),
];

const compose = (...args) => run("docker", ["compose", ...args]);
const inN8n = (...args) => compose("exec", "-T", "n8n", ...args);

compose("up", "-d", "--wait", "n8n", "mailpit");

const staging = mkdtempSync(join(tmpdir(), "lendloop-n8n-"));
try {
  writeFileSync(join(staging, "credentials.json"), JSON.stringify(credentials));
  mkdirSync(join(staging, "workflows"));
  const opsEmail = read("OPS_EMAIL") || OPS_PLACEHOLDER;
  const ids = [];
  for (const file of readdirSync(WORKFLOWS)) {
    const text = readFileSync(join(WORKFLOWS, file), "utf8");
    ids.push(JSON.parse(text).id);
    writeFileSync(
      join(staging, "workflows", file),
      text.replaceAll(OPS_PLACEHOLDER, opsEmail),
    );
  }

  inN8n("rm", "-rf", REMOTE);
  compose("cp", staging, `n8n:${REMOTE}`);
  inN8n("n8n", "import:credentials", `--input=${REMOTE}/credentials.json`);
  inN8n("n8n", "import:workflow", "--separate", `--input=${REMOTE}/workflows`);
  // The shared call must be published before the workflows that use it.
  ids.sort((id) => (id === "lendloopCall0001" ? -1 : 0));
  for (const id of ids) inN8n("n8n", "publish:workflow", `--id=${id}`);
} finally {
  // The copies hold secrets; remove them whatever happened.
  compose("exec", "-T", "-u", "root", "n8n", "rm", "-rf", REMOTE);
  rmSync(staging, { recursive: true, force: true });
}

compose("restart", "n8n");
compose("up", "-d", "--wait", "n8n");
console.log("n8n workflows are imported and published.");

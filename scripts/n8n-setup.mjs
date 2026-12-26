// Gives Convex and n8n the same signing secrets, then imports the credentials
// and workflows into n8n and publishes them.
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
import {
  convex,
  ensureEnvFile,
  ensureSecrets,
  read,
  ROOT,
  run,
} from "./env.mjs";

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

if (!read("CONVEX_SELF_HOSTED_ADMIN_KEY")) {
  console.error("Run `npm run bootstrap` first: Convex is not set up yet.");
  process.exit(1);
}

compose("up", "-d", "--wait", "backend", "n8n", "mailpit");

// Values go through standard input, which keeps secrets out of process lists.
for (const [name, value] of Object.entries({
  N8N_WEBHOOK_URL: "http://n8n:5678/webhook/lendloop-request",
  WEBHOOK_SIGNING_SECRET: read("WEBHOOK_SIGNING_SECRET"),
  CALLBACK_SIGNING_SECRET: read("CALLBACK_SIGNING_SECRET"),
})) {
  convex(["env", "set", name], { input: value });
}

// n8n reports healthy before it has registered its webhooks. An unsigned call
// is refused with 401 once the webhook exists, and gets 404 until then.
async function webhookRegistered() {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(
      "http://127.0.0.1:5678/webhook/lendloop-request",
      { method: "POST", signal: AbortSignal.timeout(5000) },
    ).catch(() => null);
    if (response?.status === 401) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("n8n did not register the notification webhook.");
}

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
  // The copy can keep the host's owner and private mode, which n8n cannot read.
  compose(
    "exec",
    "-T",
    "-u",
    "root",
    "n8n",
    "chown",
    "-R",
    "node:node",
    REMOTE,
  );
  inN8n("n8n", "import:credentials", `--input=${REMOTE}/credentials.json`);
  inN8n("n8n", "import:workflow", "--separate", `--input=${REMOTE}/workflows`);
  // The shared call must be published before the workflows that use it.
  ids.sort((id) => (id === "lendloopCall0001" ? -1 : 0));
  for (const id of ids) inN8n("n8n", "publish:workflow", `--id=${id}`);
} finally {
  // Both copies hold secrets. The local one goes first, so that a stopped
  // container cannot prevent its removal or hide the original error.
  rmSync(staging, { recursive: true, force: true });
  try {
    compose("exec", "-T", "-u", "root", "n8n", "rm", "-rf", REMOTE);
  } catch {
    console.error(`Could not remove ${REMOTE} inside the n8n container.`);
  }
}

compose("restart", "n8n");
compose("up", "-d", "--wait", "n8n");
await webhookRegistered();
console.log("n8n workflows are imported and published.");

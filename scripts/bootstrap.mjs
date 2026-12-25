// Prepares a local environment: creates .env, generates secrets, starts the
// services, obtains the Convex admin key and deploys the backend functions.
// Safe to run again: existing values are kept.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

const ENV_FILE = ".env";
if (!existsSync(ENV_FILE)) copyFileSync(".env.example", ENV_FILE);

// Parsed the way Next.js and Compose read it: quotes and comments removed.
function read(name) {
  return parseEnv(readFileSync(ENV_FILE, "utf8"))[name]?.trim() ?? "";
}

function write(name, value) {
  const text = readFileSync(ENV_FILE, "utf8");
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  writeFileSync(
    ENV_FILE,
    pattern.test(text)
      ? text.replace(pattern, () => line)
      : `${text.trimEnd()}\n${line}\n`,
  );
}

function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(`Command failed: ${command} ${args[0]}`);
    process.exit(result.status ?? 1);
  }
  return result.stdout ?? "";
}

const convex = (...args) =>
  run(process.execPath, ["node_modules/convex/bin/main.js", ...args]);

for (const name of ["CONVEX_INSTANCE_SECRET", "N8N_ENCRYPTION_KEY"]) {
  if (!read(name)) write(name, randomBytes(32).toString("hex"));
}

run("docker", ["compose", "up", "-d", "--wait"]);

if (!read("CONVEX_SELF_HOSTED_ADMIN_KEY")) {
  const output = run(
    "docker",
    ["compose", "exec", "-T", "backend", "./generate_admin_key.sh"],
    { capture: true },
  );
  const key = output.split(/\r?\n/).find((line) => line.includes("|"));
  if (!key) {
    console.error("Could not read the Convex admin key.");
    process.exit(1);
  }
  write("CONVEX_SELF_HOSTED_ADMIN_KEY", key.trim());
}

const issuer = read("CLERK_JWT_ISSUER_DOMAIN");
if (!issuer) {
  console.error(
    "Set CLERK_JWT_ISSUER_DOMAIN and the Clerk keys in .env, then run this again.",
  );
  process.exit(1);
}
convex("env", "set", "CLERK_JWT_ISSUER_DOMAIN", issuer);
convex("deploy", "--yes");

console.log("\nReady. Start the app with `npm run dev` and `npx convex dev`.");

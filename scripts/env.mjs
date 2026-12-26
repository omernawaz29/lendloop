// Reading and writing .env, shared by the setup scripts.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ENV_FILE = `${ROOT}/.env`;

export function ensureEnvFile() {
  if (!existsSync(ENV_FILE)) copyFileSync(`${ROOT}/.env.example`, ENV_FILE);
}

// Parsed the way Next.js and Compose read it: quotes and comments removed.
export function read(name) {
  return parseEnv(readFileSync(ENV_FILE, "utf8"))[name]?.trim() ?? "";
}

export function write(name, value) {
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

export function ensureSecrets(...names) {
  for (const name of names) {
    if (!read(name)) write(name, randomBytes(32).toString("hex"));
  }
}

/** Runs the Convex CLI against the deployment named in .env. */
export function convex(args, options) {
  return run(
    process.execPath,
    ["node_modules/convex/bin/main.js", ...args],
    options,
  );
}

/** Runs a command in the project folder, and stops the script if it fails. */
export function run(command, args, { capture = false, input } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    input,
    stdio: [
      input === undefined ? "ignore" : "pipe",
      capture ? "pipe" : "inherit",
      "inherit",
    ],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed: ${command} ${args.slice(0, 3).join(" ")}`);
  }
  return result.stdout ?? "";
}

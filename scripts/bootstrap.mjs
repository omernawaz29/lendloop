// Prepares a local environment: creates .env, generates secrets, starts the
// services, obtains the Convex admin key, deploys the backend and sets up n8n.
// Safe to run again: existing values are kept.
import {
  convex,
  ensureEnvFile,
  ensureSecrets,
  read,
  run,
  write,
} from "./env.mjs";

ensureEnvFile();
ensureSecrets(
  "CONVEX_INSTANCE_SECRET",
  "N8N_ENCRYPTION_KEY",
  "WEBHOOK_SIGNING_SECRET",
  "CALLBACK_SIGNING_SECRET",
);

run("docker", ["compose", "up", "-d", "--build", "--wait"]);

if (!read("CONVEX_SELF_HOSTED_ADMIN_KEY")) {
  const output = run(
    "docker",
    ["compose", "exec", "-T", "backend", "./generate_admin_key.sh"],
    { capture: true },
  );
  const key = output.split(/\r?\n/).find((line) => line.includes("|"));
  if (!key) throw new Error("Could not read the Convex admin key.");
  write("CONVEX_SELF_HOSTED_ADMIN_KEY", key.trim());
}

const issuer = read("CLERK_JWT_ISSUER_DOMAIN");
if (!issuer) {
  console.error(
    "Set CLERK_JWT_ISSUER_DOMAIN and the Clerk keys in .env, then run this again.",
  );
  process.exit(1);
}

convex(["env", "set", "CLERK_JWT_ISSUER_DOMAIN"], { input: issuer });
convex(["deploy", "--yes"]);

run(process.execPath, ["scripts/n8n-setup.mjs"]);

console.log("\nReady. Start the app with `npm run dev` and `npx convex dev`.");

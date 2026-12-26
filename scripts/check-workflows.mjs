// Fails when an exported workflow carries something that must not be committed.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const folder = fileURLToPath(new URL("../n8n/workflows/", import.meta.url));
const SECRET_VALUE =
  /\b[0-9a-f]{32,}\b|sk_(test|live)_|whsec_|-----BEGIN|Bearer [A-Za-z0-9._-]{16,}/;
const SECRET_KEY = /password|secret|apikey|token|authorization/i;

const problems = [];
function scan(value, path) {
  if (typeof value === "string") {
    if (SECRET_VALUE.test(value)) problems.push(`${path}: looks like a secret`);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY.test(key) && typeof child === "string" && child) {
      problems.push(`${path}.${key}: a secret belongs in a credential`);
    }
    scan(child, `${path}.${key}`);
  }
}

for (const file of readdirSync(folder)) {
  const workflow = JSON.parse(readFileSync(folder + file, "utf8"));
  if (Object.keys(workflow.pinData ?? {}).length) {
    problems.push(`${file}: contains pinned data`);
  }
  for (const node of workflow.nodes) {
    for (const reference of Object.values(node.credentials ?? {})) {
      if (Object.keys(reference).some((k) => k !== "id" && k !== "name")) {
        problems.push(`${file}: ${node.name} embeds credential data`);
      }
    }
  }
  scan(workflow, file);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Workflow exports are clean.");

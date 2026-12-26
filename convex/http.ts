/** Endpoints for n8n. Every request is verified before anything is read. */
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { currentDate } from "./lib/dates";
import {
  requireEnv,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verify,
} from "./lib/signing";

const MAX_BODY = 10_000;

type Body = Record<string, unknown>;

const reply = (data: unknown, status = 200) => Response.json(data, { status });
const badRequest = () => reply({ error: "bad_request" }, 400);

/** The signature covers method and path, so it is useless on another route. */
function signed(handler: (ctx: ActionCtx, body: Body) => Promise<Response>) {
  return httpAction(async (ctx, request) => {
    const raw = await request.text();
    const timestamp = request.headers.get(TIMESTAMP_HEADER);
    const { pathname } = new URL(request.url);
    const valid = await verify({
      secret: requireEnv("CALLBACK_SIGNING_SECRET"),
      message: `${timestamp}.${request.method}.${pathname}.${raw}`,
      signature: request.headers.get(SIGNATURE_HEADER),
      timestamp,
      now: Date.now(),
    });
    if (!valid) return reply({ error: "invalid_signature" }, 401);
    if (raw.length > MAX_BODY) return badRequest();

    let body: unknown = {};
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        return badRequest();
      }
    }
    if (typeof body !== "object" || body === null) return badRequest();
    return await handler(ctx, body as Body);
  });
}

const http = httpRouter();

http.route({
  path: "/automation/overdue",
  method: "GET",
  handler: signed(async (ctx) => {
    const items = await ctx.runQuery(internal.automation.overdue, {
      today: currentDate(),
    });
    return reply({ items });
  }),
});

http.route({
  path: "/automation/events/claim",
  method: "POST",
  handler: signed(async (ctx, { key, runId }) => {
    if (typeof key !== "string") return badRequest();
    if (runId !== undefined && typeof runId !== "string") return badRequest();
    return reply(
      await ctx.runMutation(internal.automation.claim, { key, runId }),
    );
  }),
});

http.route({
  path: "/automation/events/result",
  method: "POST",
  handler: signed(async (ctx, { key, ok, error }) => {
    if (typeof key !== "string" || typeof ok !== "boolean") {
      return badRequest();
    }
    const result = await ctx.runMutation(internal.automation.reportResult, {
      key,
      ok,
      error: typeof error === "string" ? error : undefined,
    });
    return result ? reply(result) : reply({ error: "not_found" }, 404);
  }),
});

http.route({
  path: "/automation/errors",
  method: "POST",
  handler: signed(async (ctx, { executionId, workflow, node, message }) => {
    if (
      typeof executionId !== "string" ||
      typeof workflow !== "string" ||
      typeof node !== "string" ||
      typeof message !== "string"
    ) {
      return badRequest();
    }
    return reply(
      await ctx.runMutation(internal.automation.recordError, {
        executionId,
        workflow,
        node,
        message,
      }),
    );
  }),
});

export default http;

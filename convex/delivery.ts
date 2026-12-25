/** Posts a notification to the n8n webhook. */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import {
  requireEnv,
  sign,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "./lib/signing";

const TIMEOUT_MS = 30_000;

export const deliver = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const payload = await ctx.runQuery(internal.automation.notification, {
      eventId,
    });
    if (!payload) return;

    let failure: string;
    try {
      const body = JSON.stringify(payload);
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const response = await fetch(requireEnv("N8N_WEBHOOK_URL"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: await sign(
            requireEnv("WEBHOOK_SIGNING_SECRET"),
            `${timestamp}.${body}`,
          ),
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        await ctx.runMutation(internal.automation.delivered, { eventId });
        return;
      }
      failure = `Webhook answered ${response.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    await ctx.runMutation(internal.automation.deliveryFailed, {
      eventId,
      error: failure,
    });
  },
});

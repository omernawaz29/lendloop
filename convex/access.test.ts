/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import {
  adminMutation,
  adminQuery,
  authedMutation,
  authedQuery,
} from "./lib/functions";
import schema from "./schema";

// Minimal functions that expose each wrapper on its own.
const probes = {
  authedQuery: authedQuery({ args: {}, handler: async () => "ok" }),
  authedMutation: authedMutation({ args: {}, handler: async () => "ok" }),
  adminQuery: adminQuery({ args: {}, handler: async () => "ok" }),
  adminMutation: adminMutation({ args: {}, handler: async () => "ok" }),
};

const modules = {
  ...import.meta.glob(["./**/*.{js,ts}", "!./**/*.{test,setup,d}.ts"]),
  "./probes.ts": async () => probes,
};

const asQuery = (name: string) =>
  makeFunctionReference<"query">(`probes:${name}`);
const asMutation = (name: string) =>
  makeFunctionReference<"mutation">(`probes:${name}`);

const ada = {
  tokenIdentifier: "clerk|ada",
  name: "Ada",
  email: "ada@example.com",
};

function setup() {
  return convexTest(schema, modules);
}

describe("users.store", () => {
  test("rejects anonymous callers", async () => {
    await expect(setup().mutation(api.users.store, {})).rejects.toThrow(
      "unauthenticated",
    );
  });

  test("rejects a token without an email", async () => {
    const t = setup().withIdentity({ tokenIdentifier: "clerk|x", name: "X" });
    await expect(t.mutation(api.users.store, {})).rejects.toThrow(
      "profile_incomplete",
    );
  });

  test("creates one ordinary user and refreshes it on later calls", async () => {
    const t = setup();
    const first = await t.withIdentity(ada).mutation(api.users.store, {});
    const second = await t
      .withIdentity({ ...ada, name: "Ada L." })
      .mutation(api.users.store, {});

    expect(second).toBe(first);
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      name: "Ada L.",
      role: "user",
      trustedLender: false,
    });
  });

  test("falls back when the name claim is blank", async () => {
    const t = setup();
    await t
      .withIdentity({ ...ada, name: " " })
      .mutation(api.users.store, {});

    const me = await t.withIdentity(ada).query(api.users.me, {});
    expect(me?.name).toBe("Neighbor");
  });

  test("keeps the role of an existing admin", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.store, {});
    await t.mutation(internal.users.setRole, {
      email: ada.email,
      role: "admin",
    });
    await t.withIdentity(ada).mutation(api.users.store, {});

    const me = await t.withIdentity(ada).query(api.users.me, {});
    expect(me).toEqual({ name: "Ada", role: "admin", trustedLender: false });
  });
});

describe("users.me", () => {
  test("is null when signed out", async () => {
    expect(await setup().query(api.users.me, {})).toBeNull();
  });
});

describe("users.setRole", () => {
  test("fails for an unknown email", async () => {
    await expect(
      setup().mutation(internal.users.setRole, {
        email: "nobody@example.com",
        role: "admin",
      }),
    ).rejects.toThrow("user_not_found");
  });

  test("refuses to guess between users sharing an email", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.store, {});
    await t
      .withIdentity({ ...ada, tokenIdentifier: "clerk|other" })
      .mutation(api.users.store, {});

    await expect(
      t.mutation(internal.users.setRole, { email: ada.email, role: "admin" }),
    ).rejects.toThrow("email_not_unique");
  });
});

describe("function wrappers", () => {
  test("reject anonymous and not-yet-stored callers", async () => {
    const t = setup();
    for (const caller of [t, t.withIdentity(ada)]) {
      await expect(caller.query(asQuery("authedQuery"), {})).rejects.toThrow(
        "unauthenticated",
      );
      await expect(
        caller.mutation(asMutation("adminMutation"), {}),
      ).rejects.toThrow("unauthenticated");
    }
  });

  test("allow users into authed functions but not admin ones", async () => {
    const t = setup();
    const user = t.withIdentity(ada);
    await user.mutation(api.users.store, {});

    expect(await user.query(asQuery("authedQuery"), {})).toBe("ok");
    expect(await user.mutation(asMutation("authedMutation"), {})).toBe("ok");
    await expect(user.query(asQuery("adminQuery"), {})).rejects.toThrow(
      "forbidden",
    );
    await expect(user.mutation(asMutation("adminMutation"), {})).rejects.toThrow(
      "forbidden",
    );
  });

  test("allow admins into admin functions", async () => {
    const t = setup();
    const admin = t.withIdentity(ada);
    await admin.mutation(api.users.store, {});
    await t.mutation(internal.users.setRole, {
      email: ada.email,
      role: "admin",
    });

    expect(await admin.query(asQuery("adminQuery"), {})).toBe("ok");
    expect(await admin.mutation(asMutation("adminMutation"), {})).toBe("ok");
  });
});

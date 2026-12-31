import { createServerFn } from "@tanstack/react-start";
import { resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import {
  readPublicReferrerExample,
  readReferrerExampleSetting,
  saveReferrerExampleSetting,
} from "@/lib/referrer-example.server";

/** Public Open an account hint. Exposes only the example code string. */
export const getReferrerCodeExample = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { example: await readPublicReferrerExample(await getSql()) };
  } catch {
    return { example: null };
  }
});

export const getReferrerExampleSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return readReferrerExampleSetting(viewer, await getSql());
  });

export const saveReferrerExampleSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { referrerCodeId?: string | null }) => ({
    referrerCodeId: data?.referrerCodeId == null || data.referrerCodeId === "" ? null : String(data.referrerCodeId),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return saveReferrerExampleSetting(viewer, data.referrerCodeId, await getSql());
  });

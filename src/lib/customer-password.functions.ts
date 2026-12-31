import { createServerFn } from "@tanstack/react-start";
import { resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  completeRequiredPasswordChange,
  getCustomerPasswordStatus,
  readMustChangePassword,
  sendCustomerPasswordReset,
  setCustomerPassword,
} from "@/lib/customer-password.server";
import { getSql } from "@/lib/db";

const CLIENT_ID = /^[a-z0-9-]{2,40}$/i;

function cleanClientId(value: unknown): string {
  const id = String(value ?? "").trim();
  if (!CLIENT_ID.test(id)) throw new Error("Unknown Customer");
  return id;
}

export const getManagedCustomerPassword = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: cleanClientId(data?.clientId) }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return getCustomerPasswordStatus(viewer, data.clientId);
  });

export const setManagedCustomerPassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (data: {
      clientId: string;
      password: string;
      confirmPassword: string;
      requireChangeAtNextLogin?: boolean;
      revokeSessions?: boolean;
    }) => ({
      clientId: cleanClientId(data?.clientId),
      password: String(data?.password ?? ""),
      confirmPassword: String(data?.confirmPassword ?? ""),
      requireChangeAtNextLogin: data?.requireChangeAtNextLogin !== false,
      revokeSessions: data?.revokeSessions !== false,
    }),
  )
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return setCustomerPassword(viewer, data);
  });

export const sendManagedCustomerPasswordReset = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: cleanClientId(data?.clientId) }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return sendCustomerPasswordReset(viewer, data.clientId);
  });

export const getMustChangePassword = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return { required: await readMustChangePassword(sql, context.userId) };
  });

export const finishRequiredPasswordChange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { password: string; confirmPassword: string }) => ({
    password: String(data?.password ?? ""),
    confirmPassword: String(data?.confirmPassword ?? ""),
  }))
  .handler(async ({ context, data }) => completeRequiredPasswordChange(context.userId, data));

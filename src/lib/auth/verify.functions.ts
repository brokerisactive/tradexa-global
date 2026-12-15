import { createServerFn } from "@tanstack/react-start";
import { lastVerifyLink } from "@/lib/auth/email-verify.server";

export const peekVerifyLink = createServerFn({ method: "GET" })
  .validator((data: { email: string }) => {
    const email = String(data?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    return { email };
  })
  .handler(async ({ data }) => {
    if (process.env.RESEND_API_KEY?.trim()) return { link: null as string | null, mailed: true };
    return { link: lastVerifyLink(data.email), mailed: false };
  });

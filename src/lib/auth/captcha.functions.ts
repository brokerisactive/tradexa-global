import { createServerFn } from "@tanstack/react-start";
import { assertRecaptchaToken } from "@/lib/auth/captcha.server";

export const verifyRecaptcha = createServerFn({ method: "POST" })
  .validator((data: { token: string }) => {
    const token = String(data?.token ?? "").trim();
    if (!token) throw new Error("Missing reCAPTCHA token.");
    return { token };
  })
  .handler(async ({ data }) => assertRecaptchaToken(data.token));

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { completeGoogleOnboarding, loadOnboardingStatus } from "@/lib/auth/onboarding.server";

export const getOnboardingStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => loadOnboardingStatus(context.userId));

export const finishGoogleOnboarding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (data: {
      firstName: string;
      surname: string;
      homeAddress: string;
      city: string;
      state: string;
      country: string;
      phoneCountryCode: string;
      phone: string;
      referrerCode: string;
      password: string;
      captchaToken: string;
    }) => ({
      firstName: String(data?.firstName ?? ""),
      surname: String(data?.surname ?? ""),
      homeAddress: String(data?.homeAddress ?? ""),
      city: String(data?.city ?? ""),
      state: String(data?.state ?? ""),
      country: String(data?.country ?? ""),
      phoneCountryCode: String(data?.phoneCountryCode ?? ""),
      phone: String(data?.phone ?? ""),
      referrerCode: String(data?.referrerCode ?? ""),
      password: String(data?.password ?? ""),
      captchaToken: String(data?.captchaToken ?? ""),
    }),
  )
  .handler(async ({ data, context }) => completeGoogleOnboarding(context.userId, data));

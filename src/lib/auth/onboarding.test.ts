import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import {
  isGoogleProfileComplete,
  resolveOnboardingStep,
} from "./onboarding.ts";

const completeProfile = {
  firstName: "Ada",
  surname: "Lovelace",
  homeAddress: "12 Market Street",
  city: "Lagos",
  state: "Lagos",
  country: "Nigeria",
  phone: "2348012345678",
  phoneCountryCode: "234",
  pendingReferrerCode: "ADMIN01",
};

describe("Google customer onboarding gate", () => {
  it("holds a new Google user on the profile step", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        hasPassword: false,
        emailVerified: false,
        firstName: "Ada",
        surname: "Lovelace",
      }),
      "profile",
    );
  });

  it("does not treat a Google-verified email as finished registration", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        hasPassword: false,
        emailVerified: true,
        ...completeProfile,
      }),
      "profile",
    );
  });

  it("requires email verification after the Google user sets a password", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        hasPassword: true,
        emailVerified: false,
        ...completeProfile,
      }),
      "verify_email",
    );
  });

  it("lets a completed, verified customer through", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        hasPassword: true,
        emailVerified: true,
        ...completeProfile,
      }),
      "complete",
    );
  });

  it("lets existing email/password customers through even if address fields are empty", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        hasPassword: true,
        emailVerified: true,
      }),
      "complete",
    );
  });

  it("lets staff and the preview fallback through", () => {
    assert.equal(
      resolveOnboardingStep({
        isStaff: true,
        hasPassword: false,
        emailVerified: false,
      }),
      "complete",
    );
    assert.equal(
      resolveOnboardingStep({
        isStaff: false,
        isDevFallback: true,
        hasPassword: false,
        emailVerified: false,
      }),
      "complete",
    );
  });

  it("requires address, country, phone, and referrer on the Google profile", () => {
    assert.equal(isGoogleProfileComplete(completeProfile), true);
    assert.equal(isGoogleProfileComplete({ ...completeProfile, homeAddress: "" }), false);
    assert.equal(isGoogleProfileComplete({ ...completeProfile, country: "" }), false);
    assert.equal(isGoogleProfileComplete({ ...completeProfile, phone: "" }), false);
    assert.equal(isGoogleProfileComplete({ ...completeProfile, pendingReferrerCode: "" }), false);
    assert.equal(
      isGoogleProfileComplete({ ...completeProfile, pendingReferrerCode: "", technicianSignup: true }),
      true,
    );
  });
});

describe("Google onboarding wiring", () => {
  it("keeps incomplete Google users off the dashboard and desk", () => {
    const access = readFileSync(new URL("../access.server.ts", import.meta.url), "utf8");
    const login = readFileSync(new URL("../../routes/login/route.tsx", import.meta.url), "utf8");
    const desk = readFileSync(new URL("../../routes/desk.tsx", import.meta.url), "utf8");
    const gate = readFileSync(new URL("../../components/customer-gate.tsx", import.meta.url), "utf8");
    const landing = readFileSync(new URL("../../components/signed-in-landing.tsx", import.meta.url), "utf8");
    const card = readFileSync(new URL("../../components/login-card.tsx", import.meta.url), "utf8");
    const server = readFileSync(new URL("./server.ts", import.meta.url), "utf8");

    assert.match(access, /assertCustomerOnboardingComplete/);
    assert.match(login, /getOnboardingStatus/);
    assert.match(login, /Complete your registration|onboarding/);
    assert.match(desk, /\/login/);
    assert.match(gate, /\/login/);
    assert.match(landing, /\/login/);
    assert.match(card, /callbackURL: "\/login"/);
    assert.match(card, /An email verification link to complete your sign up has been sent to your email/);
    assert.match(card, /VERIFY_CALLBACK_PATH/);
    assert.equal(/6-digit/.test(card), false);
    assert.match(card, /finishGoogleOnboarding/);
    assert.match(server, /emailVerified: false/);
    assert.match(server, /mapProfileToUser/);
  });
});

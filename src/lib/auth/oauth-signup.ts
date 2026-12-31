/**
 * Short-lived signup context carried across the Google OAuth round-trip.
 *
 * Kept for any leftover Google round-trip cookie. After the callback, only
 * Google name fields are copied onto the new user; address, phone, password,
 * and referrer code are collected on the completion form.
 */

import { sanitizeDialCodeInput } from "../phone.ts";
import { normalizeReferrerCode } from "../referrer-code.ts";

export const OAUTH_SIGNUP_COOKIE = "tradexa.oauth_signup";
export const OAUTH_SIGNUP_MAX_AGE_SEC = 15 * 60;

export type OauthSignupDraft = {
  referrerCode?: string;
  firstName?: string;
  surname?: string;
  homeAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  phoneCountryCode?: string;
};

function clip(value: unknown, max: number): string | undefined {
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  return text.slice(0, max);
}

/** Normalize and bound a signup draft so the cookie stays small and predictable. */
export function normalizeOauthSignupDraft(input: OauthSignupDraft | null | undefined): OauthSignupDraft {
  const draft: OauthSignupDraft = {};
  const referrerCode = normalizeReferrerCode(input?.referrerCode).slice(0, 40);
  if (referrerCode) draft.referrerCode = referrerCode;
  const firstName = clip(input?.firstName, 80);
  if (firstName) draft.firstName = firstName;
  const surname = clip(input?.surname, 80);
  if (surname) draft.surname = surname;
  const homeAddress = clip(input?.homeAddress, 160);
  if (homeAddress) draft.homeAddress = homeAddress;
  const city = clip(input?.city, 80);
  if (city) draft.city = city;
  const state = clip(input?.state, 80);
  if (state) draft.state = state;
  const country = clip(input?.country, 80);
  if (country) draft.country = country;
  const phone = clip(input?.phone, 32);
  if (phone) draft.phone = phone;
  const phoneCountryCode = sanitizeDialCodeInput(clip(input?.phoneCountryCode, 8));
  if (phoneCountryCode) draft.phoneCountryCode = phoneCountryCode;
  return draft;
}

export function encodeOauthSignupDraft(input: OauthSignupDraft | null | undefined): string | null {
  const draft = normalizeOauthSignupDraft(input);
  if (Object.keys(draft).length === 0) return null;
  return encodeURIComponent(JSON.stringify(draft));
}

export function decodeOauthSignupDraft(raw: string | null | undefined): OauthSignupDraft {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as OauthSignupDraft;
    if (!parsed || typeof parsed !== "object") return {};
    return normalizeOauthSignupDraft(parsed);
  } catch {
    try {
      const parsed = JSON.parse(raw) as OauthSignupDraft;
      if (!parsed || typeof parsed !== "object") return {};
      return normalizeOauthSignupDraft(parsed);
    } catch {
      return {};
    }
  }
}

/** Split a Google display name into first / surname when the profile is empty. */
export function splitDisplayName(name: string | null | undefined): { firstName: string; surname: string } {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", surname: "" };
  if (parts.length === 1) return { firstName: parts[0] ?? "", surname: "" };
  return { firstName: parts[0] ?? "", surname: parts.slice(1).join(" ") };
}

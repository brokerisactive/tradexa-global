/** Compact handle used to recognize the TwinkleTechnician account. */
export const TECHNICIAN_HANDLE = "twinkletechnician";

export function normalizeHandle(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type TechnicianIdentity = {
  username?: string | null;
  email?: string | null;
  name?: string | null;
  firstName?: string | null;
  surname?: string | null;
};

function extraIdentifiers(): string[] {
  return (process.env.TECHNICIAN_IDENTIFIERS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/** True when this signed-in user is the TwinkleTechnician operator account. */
export function isTechnicianIdentity(input: TechnicianIdentity): boolean {
  const email = (input.email ?? "").trim().toLowerCase();
  const emailLocal = email.split("@")[0] ?? "";
  const username = (input.username ?? "").trim().toLowerCase();
  const handles = [
    input.username,
    emailLocal,
    input.name,
    `${input.firstName ?? ""}${input.surname ?? ""}`,
  ];
  if (handles.some((value) => normalizeHandle(value) === TECHNICIAN_HANDLE)) return true;

  const extra = extraIdentifiers();
  return extra.includes(email) || extra.includes(username);
}

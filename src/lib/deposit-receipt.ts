import { getBearerToken } from "@/lib/auth/client";

export async function openDepositReceipt(path: string) {
  const headers = new Headers();
  const token = getBearerToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { credentials: "include", headers });
  if (!response.ok) throw new Error("Could not open that receipt.");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
}

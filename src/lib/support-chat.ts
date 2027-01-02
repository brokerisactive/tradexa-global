/** Pure support-chat rules: routing, unread counts, client-facing labels, and mail events. */

import { staffCanAccessClient } from "./deposit-flow.ts";

export const CLIENT_SUPPORT_LABEL = "Support";
export const CLIENT_SELF_LABEL = "You";
export const CLIENT_TICKET_OPENED_SUBJECT = "We've received your support request";
export const CLIENT_TICKET_CLOSED_SUBJECT = "Your support ticket has been closed";
export const STAFF_NEW_MESSAGE_SUBJECT = "New client support message";
export const SUPPORT_ATTACHMENT_MAX_CHARS = 1_800_000;
export const SUPPORT_CHAT_POLL_MS = 12_000;
export const SUPPORT_BADGE_POLL_MS = 30_000;

const CLIENT_FORBIDDEN = /\b(admin|twinkletechnician|technician|the desk)\b/i;

export type SupportMailEvent = "opened" | "closed" | "staff_reply" | "client_message";

export type SupportSide = "client" | "staff";

export function staffCanSeeSupportTicket(input: {
  role: string;
  staffUserId: string;
  clientAdminUserId: string | null;
  referredBy: string | null;
}) {
  return staffCanAccessClient(input);
}

/** Linked Admin (referrer-code owner) plus every TwinkleTechnician. Deduped. */
export function supportStaffRecipientIds(input: {
  linkedAdminUserId: string | null;
  linkedAdminRole: string | null;
  technicianUserIds: string[];
}) {
  const ids: string[] = [];
  const seen = new Set<string>();
  if (input.linkedAdminUserId && input.linkedAdminRole === "admin") {
    ids.push(input.linkedAdminUserId);
    seen.add(input.linkedAdminUserId);
  }
  for (const id of input.technicianUserIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function clientVisibleAuthorLabel(input: {
  viewerRole: string;
  viewerUserId: string;
  authorId: string;
  authorName: string;
}) {
  if (input.viewerRole === "client") {
    return input.authorId === input.viewerUserId ? CLIENT_SELF_LABEL : CLIENT_SUPPORT_LABEL;
  }
  return input.authorName;
}

export function clientSupportCopyIsSafe(text: string) {
  return !CLIENT_FORBIDDEN.test(text);
}

export function unreadSupportCount(
  messages: Array<{ authorId: string; createdAt: string | Date; fromClient: boolean }>,
  lastReadAt: string | Date | null | undefined,
  side: SupportSide,
) {
  const cutoff = lastReadAt ? Date.parse(String(lastReadAt instanceof Date ? lastReadAt.toISOString() : lastReadAt)) : 0;
  return messages.filter((message) => {
    const at = Date.parse(String(message.createdAt instanceof Date ? message.createdAt.toISOString() : message.createdAt));
    if (!Number.isFinite(at) || at <= cutoff) return false;
    return side === "client" ? !message.fromClient : message.fromClient;
  }).length;
}

export function nextTicketStatusAfterClientMessage(status: string) {
  return status === "closed" ? "open" : status || "open";
}

export function clientWasReopened(previousStatus: string) {
  return previousStatus === "closed";
}

/** Clients are emailed only when a ticket opens (including reopen) or closes. Staff replies stay in-app. */
export function clientEmailEventFor(event: SupportMailEvent): "opened" | "closed" | null {
  if (event === "opened" || event === "closed") return event;
  return null;
}

export function staffShouldEmailOnClientMessage() {
  return true;
}

export function supportAttachmentLooksAllowed(fileName: string, fileData: string) {
  const lower = fileName.toLowerCase();
  const looksPdf = lower.endsWith(".pdf") || fileData.startsWith("data:application/pdf");
  const looksImage = /\.(png|jpe?g|gif|webp)$/i.test(lower) || fileData.startsWith("data:image/");
  return looksPdf || looksImage;
}

export function supportAttachmentMime(fileName: string, fileData: string) {
  const match = /^data:([^;,]+)/.exec(fileData);
  if (match?.[1]) return match[1];
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

export function supportAttachmentPath(messageId: string) {
  return `/api/support/messages/${encodeURIComponent(messageId)}/attachment`;
}

export function clientSupportPortalPath() {
  return "/dashboard?support=1";
}

export function staffSupportTicketPath(ticketId: string) {
  return `/admin/support?ticket=${encodeURIComponent(ticketId)}`;
}

export function chatSubjectFromBody(body: string) {
  const text = body.trim().replace(/\s+/g, " ");
  if (text.length >= 3) return text.slice(0, 60);
  return "Support chat";
}

export function escapeSupportHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function clientOpenedEmailHtml(input: { reference: string; subject: string; link: string }) {
  return `
    <p>We've received your support request.</p>
    <p>Reference: ${escapeSupportHtml(input.reference)}</p>
    <p>Subject: ${escapeSupportHtml(input.subject)}</p>
    <p><a href="${escapeSupportHtml(input.link)}">Open your Tradexa Global portal</a></p>
  `;
}

export function clientClosedEmailHtml(input: { reference: string; subject: string; link: string }) {
  return `
    <p>Your support ticket has been closed.</p>
    <p>Reference: ${escapeSupportHtml(input.reference)}</p>
    <p>Subject: ${escapeSupportHtml(input.subject)}</p>
    <p>To reopen it, send a new message from the support chat in your portal.</p>
    <p><a href="${escapeSupportHtml(input.link)}">Open your Tradexa Global portal</a></p>
  `;
}

export function staffNewMessageEmailHtml(input: {
  clientName: string;
  subject: string;
  reference: string;
  link: string;
}) {
  return `
    <p>A client sent a new support message.</p>
    <p>Client: ${escapeSupportHtml(input.clientName)}</p>
    <p>Subject: ${escapeSupportHtml(input.subject)}</p>
    <p>Reference: ${escapeSupportHtml(input.reference)}</p>
    <p><a href="${escapeSupportHtml(input.link)}">Open the conversation</a></p>
  `;
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CLIENT_TICKET_CLOSED_SUBJECT,
  CLIENT_TICKET_OPENED_SUBJECT,
  clientClosedEmailHtml,
  clientEmailEventFor,
  clientOpenedEmailHtml,
  clientSupportCopyIsSafe,
  clientVisibleAuthorLabel,
  clientWasReopened,
  nextTicketStatusAfterClientMessage,
  staffCanSeeSupportTicket,
  supportStaffRecipientIds,
  unreadSupportCount,
} from "./support-chat.ts";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("support routing and scoping", () => {
  it("routes a client message to the linked Admin and TwinkleTechnician", () => {
    assert.deepEqual(
      supportStaffRecipientIds({
        linkedAdminUserId: "admin-1",
        linkedAdminRole: "admin",
        technicianUserIds: ["tech-1"],
      }),
      ["admin-1", "tech-1"],
    );
  });

  it("does not treat a technician-owned referrer as a linked Admin recipient twice", () => {
    assert.deepEqual(
      supportStaffRecipientIds({
        linkedAdminUserId: "tech-1",
        linkedAdminRole: "technician",
        technicianUserIds: ["tech-1"],
      }),
      ["tech-1"],
    );
  });

  it("lets an Admin see only their own clients and lets TwinkleTechnician see all", () => {
    assert.equal(
      staffCanSeeSupportTicket({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      true,
    );
    assert.equal(
      staffCanSeeSupportTicket({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      false,
    );
    assert.equal(
      staffCanSeeSupportTicket({
        role: "technician",
        staffUserId: "tech-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      true,
    );
    assert.equal(
      staffCanSeeSupportTicket({
        role: "client",
        staffUserId: "client-1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      false,
    );
  });

  it("enforces ticket access on the server", () => {
    const server = read("src/lib/support.server.ts");
    assert.match(server, /staffCanAccessClient/);
    assert.match(server, /That ticket is not yours/);
    assert.match(server, /You can only manage Clients who used your Admin referrer code/);
    const route = read("src/routes/api/support/messages/$messageId/attachment.ts");
    assert.match(route, /loadAuthorizedSupportAttachment/);
    assert.equal(route.includes("attachment_data"), false);
  });
});

describe("support unread counts and labels", () => {
  const messages = [
    { authorId: "client-1", createdAt: "2027-01-02T10:00:00.000Z", fromClient: true },
    { authorId: "admin-1", createdAt: "2027-01-02T10:05:00.000Z", fromClient: false },
    { authorId: "tech-1", createdAt: "2027-01-02T10:06:00.000Z", fromClient: false },
  ];

  it("counts unread staff replies for the client and unread client messages for staff", () => {
    assert.equal(unreadSupportCount(messages, null, "client"), 2);
    assert.equal(unreadSupportCount(messages, "2027-01-02T10:05:00.000Z", "client"), 1);
    assert.equal(unreadSupportCount(messages, "2027-01-02T10:06:00.000Z", "client"), 0);
    assert.equal(unreadSupportCount(messages, null, "staff"), 1);
    assert.equal(unreadSupportCount(messages, "2027-01-02T10:00:00.000Z", "staff"), 0);
  });

  it("shows staff replies to clients only as Support", () => {
    assert.equal(
      clientVisibleAuthorLabel({
        viewerRole: "client",
        viewerUserId: "client-1",
        authorId: "admin-1",
        authorName: "Ada Admin",
      }),
      "Support",
    );
    assert.equal(
      clientVisibleAuthorLabel({
        viewerRole: "client",
        viewerUserId: "client-1",
        authorId: "tech-1",
        authorName: "TwinkleTechnician",
      }),
      "Support",
    );
    assert.equal(
      clientVisibleAuthorLabel({
        viewerRole: "client",
        viewerUserId: "client-1",
        authorId: "client-1",
        authorName: "Chioma Client",
      }),
      "You",
    );
    assert.equal(
      clientVisibleAuthorLabel({
        viewerRole: "admin",
        viewerUserId: "admin-1",
        authorId: "client-1",
        authorName: "Chioma Client",
      }),
      "Chioma Client",
    );
  });

  it("keeps client-facing support copy free of staff role names", () => {
    const files = [
      "src/components/customer-support.tsx",
      "src/components/customer-support-widget.tsx",
      "src/components/customer-shell.tsx",
    ];
    for (const file of files) {
      const text = read(file);
      assert.equal(clientSupportCopyIsSafe(text), true, file);
      assert.equal(/TwinkleTechnician/.test(text), false, file);
      assert.equal(/\bAdmin\b/.test(text), false, file);
      assert.equal(/\btechnician\b/i.test(text), false, file);
      assert.equal(/\bthe desk\b/i.test(text), false, file);
    }
    const widget = read("src/components/customer-support-widget.tsx");
    assert.match(widget, /Chat with our support team/);
    assert.match(widget, /Support/);
  });
});

describe("support ticket status and client emails", () => {
  it("reopens a closed ticket when the client sends again", () => {
    assert.equal(nextTicketStatusAfterClientMessage("closed"), "open");
    assert.equal(nextTicketStatusAfterClientMessage("open"), "open");
    assert.equal(clientWasReopened("closed"), true);
    assert.equal(clientWasReopened("open"), false);
  });

  it("emails the client only when a ticket is opened or closed", () => {
    assert.equal(clientEmailEventFor("opened"), "opened");
    assert.equal(clientEmailEventFor("closed"), "closed");
    assert.equal(clientEmailEventFor("staff_reply"), null);
    assert.equal(clientEmailEventFor("client_message"), null);
    assert.equal(CLIENT_TICKET_OPENED_SUBJECT, "We've received your support request");
    assert.equal(CLIENT_TICKET_CLOSED_SUBJECT, "Your support ticket has been closed");
  });

  it("does not send a client email when staff reply", () => {
    const server = read("src/lib/support.server.ts");
    assert.match(server, /event: "opened"/);
    assert.match(server, /event: "closed"/);
    assert.equal(server.includes("You have a new reply from Tradexa Global support"), false);
    assert.equal(/staff_reply/.test(server), false);
    const replyFn = server.slice(server.indexOf("export async function replySupportTicket"));
    const staffBranch = replyFn.slice(replyFn.indexOf("} else {"), replyFn.indexOf("return { ok: true, reopened }"));
    assert.equal(staffBranch.includes("emailClientTicketEvent"), false);
    assert.equal(staffBranch.includes("sendDepositEmail"), false);
  });

  it("includes the reference, subject, and portal link in client emails", () => {
    const opened = clientOpenedEmailHtml({
      reference: "tick-1",
      subject: "Wallet question",
      link: "https://example.test/dashboard?support=1",
    });
    const closed = clientClosedEmailHtml({
      reference: "tick-1",
      subject: "Wallet question",
      link: "https://example.test/dashboard?support=1",
    });
    assert.match(opened, /We've received your support request/);
    assert.match(opened, /tick-1/);
    assert.match(opened, /Wallet question/);
    assert.match(opened, /dashboard\?support=1/);
    assert.match(closed, /Your support ticket has been closed/);
    assert.match(closed, /send a new message/);
    assert.equal(clientSupportCopyIsSafe(opened), true);
    assert.equal(clientSupportCopyIsSafe(closed), true);
  });
});

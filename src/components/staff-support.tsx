import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  closeSupportTicket,
  getSupportInbox,
  getSupportThread,
  sendSupportReply,
} from "@/lib/finance.functions";

type Ticket = Awaited<ReturnType<typeof getSupportInbox>>[number];
type Message = Awaited<ReturnType<typeof getSupportThread>>[number];

async function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function StaffSupportThread({
  ticketId,
  onChanged,
}: {
  ticketId: string;
  onChanged?: () => void;
}) {
  const [thread, setThread] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    setThread(await getSupportThread({ data: { ticketId } }));
  }

  useEffect(() => {
    void load().catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not load the conversation."));
  }, [ticketId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    try {
      const attachment = file
        ? { fileName: file.name, fileData: await fileToDataUrl(file) }
        : { fileName: null, fileData: null };
      await sendSupportReply({ data: { ticketId, body: reply, ...attachment } });
      setReply("");
      setFile(null);
      await load();
      onChanged?.();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not send that reply.");
    }
  }

  return (
    <div className="mt-3">
      {thread.map((message) => (
        <div key={message.id} className="mb-2 text-sm">
          <p>
            <span className="text-muted">{message.author_name}: </span>
            {message.body}
          </p>
          {message.attachment_url && (
            <a href={message.attachment_url} target="_blank" rel="noreferrer" className="underline">
              {message.attachment_name || "Attachment"}
            </a>
          )}
        </div>
      ))}
      {note && <p className="text-sm text-muted">{note}</p>}
      <form className="mt-2 grid gap-2" onSubmit={(event) => void send(event)}>
        <div className="flex gap-2">
          <input
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            className="h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3"
          />
          <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm text-primary-fg">
            Reply
          </button>
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
          className="text-sm"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </form>
      <button
        type="button"
        className="mt-2 text-sm underline"
        onClick={() => {
          void closeSupportTicket({ data: { ticketId } })
            .then(() => {
              onChanged?.();
              return load();
            })
            .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not close the ticket."));
        }}
      >
        Close conversation
      </button>
    </div>
  );
}

export function StaffSupportInbox({ initialTicketId = null }: { initialTicketId?: string | null }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketId, setTicketId] = useState<string | null>(initialTicketId);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setTickets(await getSupportInbox());
  }

  useEffect(() => {
    void reload().catch((caught) => setError(caught instanceof Error ? caught.message : "Support unavailable."));
  }, []);

  useEffect(() => {
    if (initialTicketId) setTicketId(initialTicketId);
  }, [initialTicketId]);

  const active = tickets.find((ticket) => ticket.id === ticketId) ?? null;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
      <h1 className="font-display text-3xl">Support</h1>
      <p className="text-sm text-muted">Client conversations routed to the linked Admin and TwinkleTechnician.</p>
      {error && <p className="text-sm text-down">{error}</p>}
      <section className="grid gap-4 lg:grid-cols-2">
        <ul className="rounded-2xl border border-border bg-surface p-4">
          {tickets.length === 0 && <li className="text-sm text-muted">No support tickets.</li>}
          {tickets.map((ticket) => (
            <li key={ticket.id} className="border-b border-border py-3 last:border-0">
              <button type="button" className="w-full text-left" onClick={() => setTicketId(ticket.id)}>
                <p className="text-sm font-medium">
                  {ticket.subject}
                  {ticket.unread > 0 ? ` · ${ticket.unread} new` : ""}
                </p>
                <p className="text-xs text-muted">
                  {ticket.client_name || "Client"} · {ticket.status === "closed" ? "Closed" : "Open"}
                </p>
              </button>
              <Link to="/admin/clients/$clientId" params={{ clientId: ticket.client_id }} className="text-xs underline">
                Open client
              </Link>
            </li>
          ))}
        </ul>
        <div className="rounded-2xl border border-border bg-surface p-4">
          {!active && <p className="text-sm text-muted">Select a conversation.</p>}
          {active && (
            <>
              <h2 className="font-display text-xl">{active.subject}</h2>
              <p className="mt-1 text-sm text-muted">
                {active.client_name || "Client"} · {active.status === "closed" ? "Closed" : "Open"}
              </p>
              <Link to="/admin/clients/$clientId" params={{ clientId: active.client_id }} className="text-sm underline">
                View client
              </Link>
              <StaffSupportThread ticketId={active.id} onChanged={() => void reload()} />
            </>
          )}
        </div>
      </section>
    </main>
  );
}

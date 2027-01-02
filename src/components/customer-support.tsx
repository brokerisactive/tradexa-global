import { useEffect, useState, type FormEvent } from "react";
import { getSupportInbox, getSupportThread, openSupportTicket, sendSupportReply } from "@/lib/finance.functions";
import { SUPPORT_CHAT_POLL_MS } from "@/lib/support-chat";

async function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function CustomerSupport() {
  const [tickets, setTickets] = useState<Awaited<ReturnType<typeof getSupportInbox>>>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Awaited<ReturnType<typeof getSupportThread>>>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function reload() {
    setTickets(await getSupportInbox());
  }

  useEffect(() => {
    void reload().catch((caught) => setNote(caught instanceof Error ? caught.message : "Support unavailable."));
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      void getSupportThread({ data: { ticketId: active } }).then(setMessages).catch(() => undefined);
      void reload().catch(() => undefined);
    }, SUPPORT_CHAT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [active]);

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      const attachment = file
        ? { fileName: file.name, fileData: await fileToDataUrl(file) }
        : { fileName: null, fileData: null };
      const created = await openSupportTicket({ data: { subject, body, ...attachment } });
      setSubject("");
      setBody("");
      setFile(null);
      await reload();
      setActive(created.id);
      setMessages(await getSupportThread({ data: { ticketId: created.id } }));
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not open the ticket.");
    }
  }

  return (
    <div className="grid gap-5 pb-20">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Support</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Client assistance</h1>
        <p className="mt-2 text-sm text-white/60">Send us a message and our support team will get back to you.</p>
      </section>
      <form onSubmit={(event) => void create(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4">
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="h-11 rounded-xl border border-white/15 bg-black px-3" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" className="min-h-24 rounded-xl border border-white/15 bg-black px-3 py-2" />
        <label className="text-sm text-white/70">
          Attachment (image or PDF)
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
            className="mt-1 block w-full text-sm"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Submit ticket</button>
      </form>
      <section className={`grid gap-3 ${active ? "lg:grid-cols-2" : ""}`}>
        <ul className="rounded-2xl border border-white/10 bg-[#161616] p-4">
          {tickets.length === 0 && <li className="text-sm text-white/60">No tickets yet.</li>}
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <button
                type="button"
                className="w-full py-2 text-left text-sm"
                onClick={() => {
                  setActive(ticket.id);
                  void getSupportThread({ data: { ticketId: ticket.id } }).then(setMessages);
                }}
              >
                {ticket.subject}
                {ticket.status === "closed" ? " · Closed" : ""}
                {ticket.unread > 0 ? ` · ${ticket.unread} new` : ""}
              </button>
            </li>
          ))}
        </ul>
        {active && (
          <div className="rounded-2xl border border-white/10 bg-[#161616] p-4">
            {messages.map((message) => (
              <div key={message.id} className={`mb-2 flex ${message.from_support ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${message.from_support ? "bg-white/10" : "bg-white text-black"}`}>
                  <p className="mb-1 text-[11px] opacity-70">{message.from_support ? "Support" : "You"}</p>
                  <p>{message.body}</p>
                  {message.attachment_url && (
                    <a href={message.attachment_url} target="_blank" rel="noreferrer" className="mt-1 block underline">
                      {message.attachment_name || "Attachment"}
                    </a>
                  )}
                </div>
              </div>
            ))}
            <form
              className="mt-3 grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void (async () => {
                  const attachment = replyFile
                    ? { fileName: replyFile.name, fileData: await fileToDataUrl(replyFile) }
                    : { fileName: null, fileData: null };
                  await sendSupportReply({ data: { ticketId: active, body: reply, ...attachment } });
                  setReply("");
                  setReplyFile(null);
                  setMessages(await getSupportThread({ data: { ticketId: active } }));
                  await reload();
                })().catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not send that reply."));
              }}
            >
              <input value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" />
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                className="text-sm"
                onChange={(event) => setReplyFile(event.target.files?.[0] ?? null)}
              />
              <button type="submit" className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black">Reply</button>
            </form>
          </div>
        )}
      </section>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

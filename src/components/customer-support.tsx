import { useEffect, useState, type FormEvent } from "react";
import { getSupportInbox, getSupportThread, openSupportTicket, sendSupportReply } from "@/lib/finance.functions";

export function CustomerSupport() {
  const [tickets, setTickets] = useState<Awaited<ReturnType<typeof getSupportInbox>>>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Awaited<ReturnType<typeof getSupportThread>>>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [note, setNote] = useState<string | null>(null);

  async function reload() {
    setTickets(await getSupportInbox());
  }

  useEffect(() => {
    void reload().catch((caught) => setNote(caught instanceof Error ? caught.message : "Support unavailable."));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await openSupportTicket({ data: { subject, body } });
      setSubject("");
      setBody("");
      await reload();
      setActive(created.id);
      setMessages(await getSupportThread({ data: { ticketId: created.id } }));
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not open the ticket.");
    }
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Support</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Client assistance</h1>
        <p className="mt-2 text-sm text-white/60">Send us a message and our support team will get back to you.</p>
      </section>
      <form onSubmit={(event) => void create(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4">
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="h-11 rounded-xl border border-white/15 bg-black px-3" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" className="min-h-24 rounded-xl border border-white/15 bg-black px-3 py-2" />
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
              </button>
            </li>
          ))}
        </ul>
        {active && (
          <div className="rounded-2xl border border-white/10 bg-[#161616] p-4">
            {messages.map((message) => (
              <p key={message.id} className="mb-2 text-sm">
                <span className="text-white/50">{message.author_name}: </span>
                {message.body}
              </p>
            ))}
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendSupportReply({ data: { ticketId: active, body: reply } }).then(async () => {
                  setReply("");
                  setMessages(await getSupportThread({ data: { ticketId: active } }));
                });
              }}
            >
              <input value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 flex-1 rounded-xl border border-white/15 bg-black px-3" />
              <button type="submit" className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black">Reply</button>
            </form>
          </div>
        )}
      </section>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

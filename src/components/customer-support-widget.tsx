import { useEffect, useRef, useState, type FormEvent } from "react";
import { Headphones, Paperclip, X } from "lucide-react";
import {
  getSupportChatState,
  getSupportThread,
  openSupportTicket,
  sendSupportReply,
} from "@/lib/finance.functions";
import { SUPPORT_BADGE_POLL_MS, SUPPORT_CHAT_POLL_MS, chatSubjectFromBody } from "@/lib/support-chat";

const DRAFT_KEY = "tradexa-support-draft";

type Ticket = Awaited<ReturnType<typeof getSupportChatState>>["tickets"][number];
type Message = Awaited<ReturnType<typeof getSupportThread>>[number];

function readDraft() {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(value: string) {
  try {
    localStorage.setItem(DRAFT_KEY, value);
  } catch {
    /* storage unavailable */
  }
}

async function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function CustomerSupportWidget({ hidden = false }: { hidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(readDraft());
    const params = new URLSearchParams(window.location.search);
    if (params.get("support") === "1") setOpen(true);
  }, []);

  useEffect(() => {
    writeDraft(draft);
  }, [draft]);

  async function refreshBadge() {
    const state = await getSupportChatState();
    setUnread(state.unread);
    setTickets(state.tickets);
    return state;
  }

  async function refreshThread(ticketId: string | null) {
    if (!ticketId) {
      setMessages([]);
      return;
    }
    setMessages(await getSupportThread({ data: { ticketId } }));
  }

  useEffect(() => {
    let live = true;
    async function tick() {
      try {
        const state = await refreshBadge();
        if (!live) return;
        if (open) {
          const nextId = activeId ?? state.activeId;
          if (nextId && nextId !== activeId) setActiveId(nextId);
          await refreshThread(nextId);
          const after = await getSupportChatState();
          if (live) {
            setUnread(after.unread);
            setTickets(after.tickets);
          }
        }
      } catch {
        /* keep the last known badge */
      }
    }
    void tick();
    const timer = window.setInterval(() => void tick(), open ? SUPPORT_CHAT_POLL_MS : SUPPORT_BADGE_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [open, activeId]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, open]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body && !file) return;
    setBusy(true);
    setNote(null);
    try {
      const attachment = file
        ? { fileName: file.name, fileData: await fileToDataUrl(file) }
        : { fileName: null, fileData: null };
      if (!activeId) {
        const created = await openSupportTicket({
          data: { subject: chatSubjectFromBody(body || file?.name || "Support chat"), body, ...attachment },
        });
        setActiveId(created.id);
        await refreshThread(created.id);
      } else {
        await sendSupportReply({ data: { ticketId: activeId, body, ...attachment } });
        await refreshThread(activeId);
      }
      setDraft("");
      setFile(null);
      const state = await refreshBadge();
      setUnread(state.unread);
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not send that message.");
    } finally {
      setBusy(false);
    }
  }

  if (hidden) return null;

  return (
    <>
      <button
        type="button"
        aria-label={unread > 0 ? `Support, ${unread} unread` : "Support"}
        onClick={() => setOpen(true)}
        className="fixed z-30 grid h-14 w-14 place-items-center rounded-full bg-[#c9a066] text-[#1a140c] shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
        style={{
          right: "max(1rem, env(safe-area-inset-right))",
          bottom: "max(5.5rem, calc(env(safe-area-inset-bottom) + 4.5rem))",
        }}
      >
        <Headphones className="h-6 w-6" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-[#e06a58] px-1 text-[11px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-40 md:pointer-events-none">
          <button
            type="button"
            aria-label="Close support"
            className="absolute inset-0 bg-black/55 md:hidden"
            onClick={() => setOpen(false)}
          />
          <section
            className="pointer-events-auto absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-[1.4rem] border border-white/10 bg-[#121212] text-white shadow-2xl md:inset-auto md:right-5 md:bottom-28 md:h-[min(34rem,calc(100dvh-8rem))] md:w-[380px] md:rounded-[1.4rem]"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
            role="dialog"
            aria-label="Support"
          >
            <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
              <div>
                <h2 className="text-lg font-semibold">Support</h2>
                <p className="text-sm text-white/60">Chat with our support team</p>
              </div>
              <button
                type="button"
                aria-label="Close support"
                className="grid h-11 w-11 place-items-center rounded-xl text-white/80"
                onClick={() => setOpen(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex items-center justify-between gap-2 px-4 py-2">
              <button
                type="button"
                className="text-sm text-white/70 underline"
                onClick={() => {
                  setActiveId(null);
                  setMessages([]);
                  setShowPast(false);
                }}
              >
                Start new conversation
              </button>
              {tickets.length > 0 && (
                <button type="button" className="text-sm text-white/70 underline" onClick={() => setShowPast((value) => !value)}>
                  {showPast ? "Hide past conversations" : "Past conversations"}
                </button>
              )}
            </div>

            {showPast && (
              <ul className="max-h-28 overflow-y-auto border-y border-white/10 px-4 py-2">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      className={`w-full py-2 text-left text-sm ${ticket.id === activeId ? "text-white" : "text-white/70"}`}
                      onClick={() => {
                        setActiveId(ticket.id);
                        setShowPast(false);
                        void refreshThread(ticket.id);
                      }}
                    >
                      {ticket.subject}
                      {ticket.status === "closed" ? " · Closed" : ""}
                      {ticket.unread > 0 ? ` · ${ticket.unread} new` : ""}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {messages.length === 0 && (
                <p className="text-sm text-white/55">Send a message and our support team will reply here.</p>
              )}
              {messages.map((message) => (
                <div key={message.id} className={`flex ${message.from_support ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                      message.from_support ? "bg-white/10 text-white" : "bg-[#c9a066] text-[#1a140c]"
                    }`}
                  >
                    <p className={`mb-1 text-[11px] ${message.from_support ? "text-white/55" : "text-[#1a140c]/70"}`}>
                      {message.from_support ? "Support" : "You"}
                    </p>
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    {message.attachment_url && (
                      <a href={message.attachment_url} target="_blank" rel="noreferrer" className="mt-1 block underline">
                        {message.attachment_name || "Attachment"}
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={(event) => void send(event)} className="border-t border-white/10 p-3">
              {file && <p className="mb-2 truncate text-xs text-white/60">{file.name}</p>}
              {note && <p className="mb-2 text-xs text-white/70">{note}</p>}
              <div className="flex items-end gap-2">
                <label className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/15">
                  <Paperclip className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                    className="sr-only"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Write a message"
                  className="min-h-11 flex-1 resize-none rounded-xl border border-white/15 bg-black px-3 py-2 text-sm"
                  rows={2}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black disabled:opacity-50"
                >
                  Send
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";
import { confirmDeposit } from "@/lib/finance.server";

function validSignature(raw: string, signature: string, secret: string) {
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
        if (!secret) return new Response("Webhook secret is not configured.", { status: 503 });
        const raw = await request.text();
        const signature = request.headers.get("x-tradexa-signature") ?? "";
        if (!validSignature(raw, signature, secret)) return new Response("Invalid signature.", { status: 401 });
        const body = JSON.parse(raw) as {
          eventId?: string;
          depositRef?: string;
          amount?: number;
          confirmed?: boolean;
        };
        if (!body.confirmed) return Response.json({ ok: true, ignored: true });
        if (!body.eventId || !body.depositRef || !Number.isFinite(body.amount)) {
          return new Response("Missing payment fields.", { status: 400 });
        }
        const result = await confirmDeposit({
          depositRef: body.depositRef,
          amount: Number(body.amount),
          eventId: body.eventId,
          actor: {
            userId: "payment-webhook",
            name: "Payment webhook",
            email: "",
            role: "technician",
            clientId: null,
          },
        });
        return Response.json(result);
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { resolveAccess } from "@/lib/access.server";
import { auth } from "@/lib/auth/server";
import { loadAuthorizedDepositReceipt } from "@/lib/deposit.server";

async function viewerFromRequest(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  return resolveAccess(session.user.id);
}

export const Route = createFileRoute("/api/deposits/$depositId/receipt")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const viewer = await viewerFromRequest(request);
        if (!viewer) return new Response("Sign in to view this receipt.", { status: 401 });
        try {
          const receipt = await loadAuthorizedDepositReceipt(viewer, params.depositId);
          return new Response(receipt.bytes, {
            status: 200,
            headers: {
              "Content-Type": receipt.mime,
              "Content-Disposition": `inline; filename="${receipt.fileName.replaceAll('"', "")}"`,
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch {
          return new Response("Unknown deposit receipt.", { status: 404 });
        }
      },
    },
  },
});

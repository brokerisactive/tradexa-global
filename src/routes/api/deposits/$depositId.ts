import { createFileRoute } from "@tanstack/react-router";
import { resolveAccess } from "@/lib/access.server";
import { auth } from "@/lib/auth/server";
import { getClientDeposit } from "@/lib/deposit.server";

async function viewerFromRequest(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  return resolveAccess(session.user.id);
}

export const Route = createFileRoute("/api/deposits/$depositId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const viewer = await viewerFromRequest(request);
        if (!viewer) return new Response("Sign in to view this deposit request.", { status: 401 });
        if (viewer.role !== "client" || !viewer.clientId) {
          return new Response("Unknown deposit request.", { status: 404 });
        }
        try {
          const deposit = await getClientDeposit(viewer.clientId, params.depositId);
          return Response.json(deposit, {
            headers: { "Cache-Control": "private, no-store" },
          });
        } catch {
          return new Response("Unknown deposit request.", { status: 404 });
        }
      },
    },
  },
});

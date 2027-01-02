import { createFileRoute } from "@tanstack/react-router";
import { resolveAccess } from "@/lib/access.server";
import { auth } from "@/lib/auth/server";
import { loadAuthorizedSupportAttachment } from "@/lib/support.server";

async function viewerFromRequest(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  return resolveAccess(session.user.id);
}

export const Route = createFileRoute("/api/support/messages/$messageId/attachment")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const viewer = await viewerFromRequest(request);
        if (!viewer) return new Response("Sign in to view this attachment.", { status: 401 });
        try {
          const file = await loadAuthorizedSupportAttachment(viewer, params.messageId);
          return new Response(file.bytes, {
            status: 200,
            headers: {
              "Content-Type": file.mime,
              "Content-Disposition": `inline; filename="${file.fileName.replaceAll('"', "")}"`,
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch {
          return new Response("Unknown attachment.", { status: 404 });
        }
      },
    },
  },
});

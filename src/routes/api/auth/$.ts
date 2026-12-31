import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { isVerifyTokenUsed, markVerifyTokenUsed } from "@/lib/auth/email-verify-link.server";

async function handleAuth(request: Request) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname.endsWith("/verify-email")) {
    const token = url.searchParams.get("token") ?? "";
    if (token && (await isVerifyTokenUsed(token))) {
      return Response.redirect(new URL("/verify-email?error=TOKEN_USED", url.origin), 302);
    }
    const response = await auth.handler(request);
    const location = response.headers.get("location") ?? "";
    if (token && response.status >= 300 && response.status < 400 && !/[?&]error=/.test(location)) {
      await markVerifyTokenUsed(token, "");
    }
    return response;
  }
  return auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handleAuth(request),
      POST: ({ request }) => auth.handler(request),
    },
  },
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("direct Google OAuth wiring", () => {
  it("uses Better Auth social Google instead of the Grok broker", () => {
    const server = read("src/lib/auth/server.ts");
    const client = read("src/lib/auth/client.ts");
    const login = read("src/components/login-card.tsx");
    const popup = read("src/lib/auth/popup.server.ts");

    assert.match(server, /socialProviders/);
    assert.match(server, /GOOGLE_CLIENT_ID/);
    assert.match(server, /GOOGLE_CLIENT_SECRET/);
    assert.equal(/grok-google/.test(server), false);
    assert.equal(/GROK_AUTH_ISSUER/.test(server), false);
    assert.equal(/genericOAuth/.test(server), false);

    assert.match(client, /signIn\.social/);
    assert.equal(/signIn\.oauth2/.test(client), false);
    assert.equal(/grok-google/.test(client), false);

    assert.match(login, /Continue with Google/);
    assert.match(login, /getGoogleSignInEnabled/);
    assert.match(login, /callbackURL: "\/login"/);
    assert.equal(/stashOauthSignup/.test(login), false);
    assert.equal(/grok-google/.test(login), false);
    assert.equal(/Admin referrer code/.test(login), false);
    assert.equal(/Enter the Admin referrer code/.test(login), false);
    assert.match(login, /Referrer code/);
    assert.match(login, /Enter referrer code/);

    assert.match(popup, /signInSocial/);
    assert.equal(/signInWithOAuth2/.test(popup), false);
  });
});

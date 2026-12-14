// The silent sign-in, on a page of its own. A frontend sends the person here
// when it holds no sign-in: Internet Identity is asked, without showing
// anything, for a credential for the sign-in it already keeps for the app (the
// one made on the launchpad or on another frontend). The person comes back
// signed in, or signed out exactly as they were.
//
// It runs over the redirect transport, because a page load has no click to
// open a window with. The flow leaves this page and replays here on the way
// back, so it starts on load, with nothing in front of it.

import { AuthClient, Principal } from "./vendor/icp-sdk.js";
import { clientOptions, derivationOrigin, markSilentSignInTried } from "./session.js";

// Only a path on this site: anything else would make this page an open redirect.
function nextPath() {
  const next = new URLSearchParams(location.search).get("next") ?? "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

// The account to ask for, when the page that sent the person here knew it.
// Without it Internet Identity answers only when it keeps a single sign-in for
// the app.
function hint() {
  const text = new URLSearchParams(location.search).get("hint");
  if (!text) return undefined;
  try {
    return Principal.fromText(text);
  } catch {
    return undefined;
  }
}

async function main() {
  // Whatever happens next, this tab has had its try.
  markSilentSignInTried();
  const next = nextPath();
  const client = new AuthClient({
    ...clientOptions(await derivationOrigin()),
    transport: "redirect",
    prompt: "none",
    hint: hint(),
  });
  try {
    await client.signIn({ returnTo: next });
  } catch (error) {
    // No sign-in to resume, or one that needs the person: the page they came
    // from shows its sign-in button.
    console.info("No silent sign-in:", error?.message ?? error);
    location.replace(next);
  }
}

main();

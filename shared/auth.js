// The sign-in widget every frontend shows: a button that signs in with
// Internet Identity (and out again), and a read-only box with the principal
// the page is signed in as.
//
// Each page derives its principal for the origin in its own
// `/.well-known/ii-derivation-origin`, which the sync step in
// `well-known.js` points at the launchpad. So the launchpad and every app
// sign the same person in as the same principal.
//
// And the person signs in once. A page that holds no sign-in asks Internet
// Identity, without showing anything, for the one made on another frontend
// (reauth.js). Only when there is none does the button ask them.

import { AuthClient } from "./vendor/icp-sdk.js";
import {
  REAUTH_PATH,
  clientOptions,
  derivationOrigin,
  isLocalNetwork,
  markSilentSignInTried,
  silentSignInDeclared,
  silentSignInTried,
} from "./session.js";

// Sends the page to the silent sign-in, once per tab, when it could work:
// principals are shared (there is a derivation origin), and this origin
// declares the page Internet Identity returns to. `true` when the page is
// leaving.
async function trySilentSignIn(origin) {
  if (isLocalNetwork || !origin || silentSignInTried()) return false;
  if (!(await silentSignInDeclared())) return false;
  markSilentSignInTried();
  const here = new URLSearchParams(location.search);
  const there = new URLSearchParams({ next: location.pathname });
  // The launchpad's buttons say who is signed in there.
  if (here.get("hint")) there.set("hint", here.get("hint"));
  location.replace(`${REAUTH_PATH}?${there}`);
  return true;
}

async function main() {
  const button = document.getElementById("sign-in");
  const principal = document.getElementById("principal");
  const note = document.getElementById("auth-note");

  const origin = await derivationOrigin();
  const client = new AuthClient(clientOptions(origin));

  if (!client.isAuthenticated() && (await trySilentSignIn(origin))) return;

  if (note) {
    note.textContent = origin
      ? `Principals are derived for ${origin}.`
      : "Principals are derived for this page's own origin.";
  }

  const render = () => {
    const who = client.getPrincipal();
    principal.value = who ? who.toText() : "";
    button.textContent = who ? "Sign out" : "Sign in with Internet Identity";
    button.disabled = false;
    // For a page that links to the other frontends, such as the launchpad.
    document.dispatchEvent(new CustomEvent("sign-in-changed", { detail: who?.toText() }));
  };

  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (client.isAuthenticated()) {
        // Signing out ends the sign-in Internet Identity keeps, so no frontend
        // can resume it. This tab does not ask again either.
        markSilentSignInTried();
        await client.signOut();
      } else {
        await client.signIn();
      }
    } catch (error) {
      console.error(error);
      if (note) note.textContent = `Sign-in failed: ${error?.message ?? error}`;
    } finally {
      render();
    }
  });

  // Another tab signing in or out changes what this one shows.
  client.subscribe(render);
  render();
}

main();

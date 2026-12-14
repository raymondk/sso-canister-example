// The sign-in widget every frontend shows: a button that signs in with
// Internet Identity (and out again), and a read-only box with the principal
// the page is signed in as.
//
// Each page derives its principal for the origin in its own
// `/.well-known/ii-derivation-origin`, which the sync step in
// `well-known.js` points at the launchpad. So the launchpad and every app
// sign the same person in as the same principal.

import { AuthClient, safeGetCanisterEnv } from "./vendor/icp-sdk.js";

// The Internet Identity canister, which has the same id on mainnet and on a
// local network started with `ii: true`.
const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";

// A local network serves every canister under `localhost`.
const isLocalNetwork =
  location.hostname === "localhost" || location.hostname.endsWith(".localhost");

// Where the identity provider is. Leaving it out means mainnet's, id.ai. A
// local network serves its own Internet Identity at `id.ai.localhost`, on the
// same port as everything else.
function identityProvider() {
  if (!isLocalNetwork) return undefined;
  const port = location.port ? `:${location.port}` : "";
  return {
    authorizeUrl: `${location.protocol}//id.ai.localhost${port}/authorize`,
    canisterId: II_CANISTER_ID,
  };
}

// The origin this canister derives principals for, as the sync step wrote it,
// or undefined to derive them for this page's own origin.
//
// Internet Identity checks it by fetching the launchpad's
// `ii-alternative-origins`, and refuses the sign-in unless this page's origin
// is listed there. The sync step lists only `https://<canister-id>.icp.net`
// origins, so open the frontends at those URLs on mainnet.
//
// Not used on a local network: those names do not resolve to it, so Internet
// Identity would refuse every sign-in. Locally each page signs in for its own
// origin instead, and shows a principal of its own.
async function derivationOrigin() {
  if (isLocalNetwork) return undefined;
  try {
    const response = await fetch("/.well-known/ii-derivation-origin", { cache: "no-store" });
    if (!response.ok) return undefined;
    return (await response.text()).trim() || undefined;
  } catch {
    return undefined;
  }
}

async function main() {
  const button = document.getElementById("sign-in");
  const principal = document.getElementById("principal");
  const note = document.getElementById("auth-note");

  // The asset canister hands the page the network's root key in the `ic_env`
  // cookie. Only a local network needs it, since its key is not mainnet's.
  const env = safeGetCanisterEnv();
  const origin = await derivationOrigin();

  const client = new AuthClient({
    identityProvider: identityProvider(),
    derivationOrigin: origin,
    agentOptions: isLocalNetwork && env?.IC_ROOT_KEY ? { rootKey: env.IC_ROOT_KEY } : undefined,
  });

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
  };

  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (client.isAuthenticated()) {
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

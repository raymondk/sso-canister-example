// What the sign-in widget (auth.js) and the silent sign-in page (reauth.js)
// share: how a client is built on this page, and whether a silent sign-in can
// be tried here.

import { safeGetCanisterEnv } from "./vendor/icp-sdk.js";

// The Internet Identity canister, which has the same id on mainnet and on a
// local network started with `ii: true`.
const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";

// A local network serves every canister under `localhost`.
export const isLocalNetwork =
  location.hostname === "localhost" || location.hostname.endsWith(".localhost");

// The page that signs in silently, and the callback Internet Identity returns
// to. It must be listed in this origin's `/.well-known/ii-auth-callbacks`.
export const REAUTH_PATH = "/reauth.html";

// Set once this tab has tried a silent sign-in, or the person signed out here,
// so a page load does not send them round again.
const TRIED_KEY = "sso-tried";

export const silentSignInTried = () => sessionStorage.getItem(TRIED_KEY) === "1";
export const markSilentSignInTried = () => sessionStorage.setItem(TRIED_KEY, "1");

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

// The origin this canister derives principals for, as the sync step or the
// engine wrote it, or undefined to derive them for this page's own origin.
//
// Internet Identity checks it by fetching that origin's
// `ii-alternative-origins`, and refuses the sign-in unless this page's origin
// is listed there.
//
// Not used on a local network: the `.icp.net` names in the file do not resolve
// to it, so Internet Identity would refuse every sign-in. Locally each page
// signs in for its own origin instead, and shows a principal of its own.
export async function derivationOrigin() {
  if (isLocalNetwork) return undefined;
  try {
    const response = await fetch("/.well-known/ii-derivation-origin", { cache: "no-store" });
    if (!response.ok) return undefined;
    return (await response.text()).trim() || undefined;
  } catch {
    return undefined;
  }
}

// The options every client on this page is built with. `resumable` asks
// Internet Identity to keep the sign-in, so that another frontend of the app
// can be given its own credential for it without asking the person again.
export function clientOptions(origin) {
  // The asset canister hands the page the network's root key in the `ic_env`
  // cookie. Only a local network needs it, since its key is not mainnet's.
  const env = safeGetCanisterEnv();
  return {
    identityProvider: identityProvider(),
    derivationOrigin: origin,
    resumable: true,
    agentOptions: isLocalNetwork && env?.IC_ROOT_KEY ? { rootKey: env.IC_ROOT_KEY } : undefined,
  };
}

// Whether a silent sign-in can come back to this origin: Internet Identity
// returns only to a callback the origin itself declares, and one it cannot
// match is a sign-in that never comes back. A custom domain is declared only
// once something writes it into the file, so check before leaving the page.
export async function silentSignInDeclared() {
  try {
    const response = await fetch("/.well-known/ii-auth-callbacks", { cache: "no-store" });
    if (!response.ok) return false;
    const { callbacks } = await response.json();
    return Array.isArray(callbacks) && callbacks.includes(location.origin + REAUTH_PATH);
  } catch {
    return false;
  }
}

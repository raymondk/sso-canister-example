// Sync step, run by icp-cli-quickjs-plugin on each frontend canister after its
// assets are synced. It writes the three files that let the frontends share one
// Internet Identity sign-in, the same three that certified-assets'
// `on_config_update` writes, with the same formats:
//
// - `/.well-known/ic-domains`: the canister's own domains, one per line.
// - `/.well-known/ii-derivation-origin`: the launcher's origin,
//   so every frontend derives its principals for the launcher's origin.
// - `/.well-known/ii-alternative-origins`: the origins that may derive
//   principals for this canister's origin, as `{"alternativeOrigins":[...]}`.
//   The launcher lists its own origin and every other frontend's; any other
//   frontend lists only its own, since nothing derives against it.
//
// - `/.well-known/ii-auth-callbacks`: the pages on this canister's own origin
//   that Internet Identity may return a sign-in to, as `{"callbacks":[...]}`.
//   Each frontend lists its `/reauth.html`, the page that signs a person in
//   without asking when they signed in on another frontend already.
//   `on_config_update` does not write this one.
//
// Every canister's domain is `<canister-id>.icp.net`, served over `https://`,
// in every environment. On a local network these names do not resolve, so the
// files are written all the same but Internet Identity cannot verify them there.
//
// Fields, from the step in icp.yaml:
//   launcher   the name of the canister the others derive against
//   frontends  the names of every frontend canister, comma-separated,
//              the launcher included

const DOMAIN_SUFFIX = "icp.net";

function requireField(name) {
  const value = (fields[name] ?? "").trim();
  if (!value) throw new Error(`the step's \`fields\` has no \`${name}\``);
  return value;
}

const launcher = requireField("launcher");
const frontends = requireField("frontends")
  .split(",")
  .map((name) => name.trim())
  .filter((name) => name.length > 0);

if (!frontends.includes(launcher)) {
  throw new Error(`the launcher \`${launcher}\` is not one of the frontends: ${frontends.join(", ")}`);
}

function idOf(name) {
  const id = canisterIds[name];
  if (!id) throw new Error(`no canister named \`${name}\` in this project`);
  return id;
}

function domainOf(name) {
  return `${idOf(name)}.${DOMAIN_SUFFIX}`;
}

// The canister being synced, by name.
const me = frontends.find((name) => idOf(name) === canisterId);
if (!me) {
  throw new Error(
    `canister ${canisterId} is not one of the frontends (${frontends.join(", ")}); ` +
      "add it to the step's `frontends` field",
  );
}

const myDomains = [domainOf(me)];
const derivationOrigin = `https://${domainOf(launcher)}`;

// Own domains first, then the other frontends', each once.
const alternativeOrigins =
  me === launcher
    ? [...new Set([...myDomains, ...frontends.map(domainOf)])].map((d) => `https://${d}`)
    : myDomains.map((d) => `https://${d}`);

// The page a silent sign-in returns to, on each of this canister's domains.
const callbacks = myDomains.map((d) => `https://${d}/reauth.html`);

const assets = [
  {
    key: "/.well-known/ic-domains",
    content_type: "text/plain",
    headers: [],
    content: encodeUtf8(myDomains.map((d) => `${d}\n`).join("")),
  },
  {
    key: "/.well-known/ii-derivation-origin",
    content_type: "text/plain",
    headers: [],
    content: encodeUtf8(derivationOrigin),
  },
  {
    key: "/.well-known/ii-alternative-origins",
    content_type: "application/json",
    // Internet Identity reads this file from its own origin.
    headers: [["Access-Control-Allow-Origin", "*"]],
    content: encodeUtf8(JSON.stringify({ alternativeOrigins })),
  },
  {
    key: "/.well-known/ii-auth-callbacks",
    content_type: "application/json",
    // Internet Identity reads this file from its own origin too.
    headers: [["Access-Control-Allow-Origin", "*"]],
    content: encodeUtf8(JSON.stringify({ callbacks })),
  },
];

// One all-or-nothing write. The canister's own interface (its `candid:service`
// metadata) types the call, so the plain objects above need no Candid.
callTyped(self, "upload_assets", assets);

eprint(`${me}: ic-domains ${myDomains.join(", ")}`);
eprint(`${me}: ii-derivation-origin ${derivationOrigin}`);
eprint(`${me}: ii-alternative-origins ${alternativeOrigins.join(", ")}`);
eprint(`${me}: ii-auth-callbacks ${callbacks.join(", ")}`);

// ───────── The launchpad's app list ─────────
//
// On the step that names a `backend` (the launchpad's), also send that canister
// the list of frontends the launchpad page draws its buttons from: each one's
// name and icon from `apps.json` (declared under the `apps` key), and its
// domain. The launchpad leaves itself out of the buttons.

const backend = (fields.backend ?? "").trim();
if (backend) {
  const appsPath = (fileKeys.apps ?? [])[0];
  if (!appsPath) throw new Error("the step names a `backend` but declares no `apps` file");
  const apps = JSON.parse(files[appsPath]);

  // An icon path in `apps.json` is a file the app serves itself. On mainnet it
  // is loaded from the app's `.icp.net` domain; on a local network, where that
  // name does not resolve, from the app's canister URL on the local gateway.
  const iconUrl = (name, path) => {
    if (!path) return null;
    if (environment === "ic") return `https://${domainOf(name)}${path}`;
    // `gatewayUrl` is like `http://localhost:8000/`. QuickJS has no `URL`, so
    // it is taken apart by hand.
    const match = /^(https?):\/\/([^/:]+)(:\d+)?/.exec(gatewayUrl ?? "");
    if (!match) return null;
    const [, scheme, hostname, port = ""] = match;
    const host = hostname === "127.0.0.1" ? "localhost" : hostname;
    return `${scheme}://${idOf(name)}.${host}${port}${path}`;
  };

  const list = frontends.map((name) => [
    idOf(name),
    {
      domains: [domainOf(name)],
      name: apps[name]?.name ?? name,
      icon: iconUrl(name, apps[name]?.icon),
    },
  ]);

  // Typed by the backend's own interface, read from its `candid:service`
  // metadata.
  callTyped(backend, "set_apps", list);
  eprint(`${me}: sent ${backend} ${list.length} apps: ${list.map(([, a]) => a.name).join(", ")}`);
}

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
// Every canister's domain depends on the environment being synced:
// - `ic`: `<canister-id>.icp.net`, served over `https://`;
// - any other (a local network): `<canister-name>.local.localhost:8000`,
//   served over `http://` by the local network's gateway on port 8000 (see
//   icp.yaml). The local gateway serves a canister at `<name>.local.localhost`
//   (and at `<canister-id>.localhost`), but not at `<canister-id>.local.localhost`,
//   so the name is what makes these origins reachable.
//
// Fields, from the step in icp.yaml:
//   launcher   the name of the canister the others derive against
//   frontends  the names of every frontend canister, comma-separated,
//              the launcher included

const isIc = environment === "ic";
const DOMAIN_SUFFIX = isIc ? "icp.net" : "local.localhost:8000";
const SCHEME = isIc ? "https" : "http";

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
  return `${isIc ? idOf(name) : name}.${DOMAIN_SUFFIX}`;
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
const derivationOrigin = `${SCHEME}://${domainOf(launcher)}`;

// Own domains first, then the other frontends', each once.
const alternativeOrigins =
  me === launcher
    ? [...new Set([...myDomains, ...frontends.map(domainOf)])].map((d) => `${SCHEME}://${d}`)
    : myDomains.map((d) => `${SCHEME}://${d}`);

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
];

// One all-or-nothing write. The canister's own interface (its `candid:service`
// metadata) types the call, so the plain objects above need no Candid.
callTyped(self, "upload_assets", assets);

eprint(`${me}: ic-domains ${myDomains.join(", ")}`);
eprint(`${me}: ii-derivation-origin ${derivationOrigin}`);
eprint(`${me}: ii-alternative-origins ${alternativeOrigins.join(", ")}`);

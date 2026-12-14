# One Internet Identity sign-in across several canisters

Three frontends (`launchpad`, `openhr`, `openteam`) and a backend. A person who
signs in with Internet Identity on any frontend gets the same principal on all of
them, because every frontend derives its principals for the launchpad's origin.

## What it demonstrates

- **Certified asset canisters from a release.** Each frontend is a
  [dfinity/certified-assets](https://github.com/dfinity/certified-assets) canister,
  `v1.1.0-beta.5`, deployed as that release's static-site recipe deploys one: the
  released canister wasm, synced by the released sync plugin. The canister only
  accepts a sync plugin of its own version, so the two are pinned together in
  `icp.yaml`.
- **A second sync step in JavaScript.** After the assets are synced,
  [icp-cli-quickjs-plugin](https://github.com/dfinity/icp-cli-quickjs-plugin) 0.1.0
  runs [`sync/well-known.js`](sync/well-known.js) against the same canister. It
  writes three files with `upload_assets`, in the formats certified-assets'
  `on_config_update` uses (see
  [certified-assets#156](https://github.com/dfinity/certified-assets/pull/156)),
  without anyone having to call `on_config_update`:

  | File | `launchpad` | `openhr`, `openteam` |
  |---|---|---|
  | `/.well-known/ic-domains` | its own domain | its own domain |
  | `/.well-known/ii-derivation-origin` | the launchpad's origin | the launchpad's origin |
  | `/.well-known/ii-alternative-origins` | its own origin, then every other frontend's | its own origin |

  The domains depend on the environment being synced:

  | Environment | Domain | Origin |
  |---|---|---|
  | `ic` | `<canister-id>.icp.net` | `https://<canister-id>.icp.net` |
  | any other (`local`) | `<canister-name>.local.localhost:8000` | `http://<canister-name>.local.localhost:8000` |

  Locally the canister's name is used, not its id, because the local gateway serves
  a canister at `<name>.local.localhost` (and at `<id>.localhost`) but not at
  `<id>.local.localhost`. The port is the local network's fixed gateway port in
  `icp.yaml`.

  `ii-alternative-origins` is served with `Access-Control-Allow-Origin: *`, since
  Internet Identity fetches it.
- **A sign-in widget on every page.** [`shared/auth.js`](shared/auth.js) adds a
  *Sign in with Internet Identity* button and a read-only box showing the signed-in
  principal. It reads the page's own `/.well-known/ii-derivation-origin` and passes
  it to the `AuthClient` as the derivation origin.
- **Keeping the written files across deploys.** Each site lists the three files in
  `_preserve`, so the asset sync of the next deploy does not delete them before the
  JavaScript step writes them again.
- **A launchpad drawn from a backend.** `launchpad-backend` is a small Motoko
  canister ([`backend/main.mo`](backend/main.mo)), built with the
  `@dfinity/motoko` recipe from its entry in `mops.toml`. `toggle.sh` sends it a
  list of apps with names and icons, which it keeps across upgrades, and the
  launchpad page draws one button per app from it.

## Project structure

```
.
├── icp.yaml              # the four canisters and their sync steps
├── sync/well-known.js    # the quickjs sync step: writes the .well-known files
├── shared                # copied into every frontend at build time
│   ├── auth.js           # the sign-in button and principal box
│   ├── auth.css
│   └── vendor/icp-sdk.js # the ICP JavaScript SDK, pre-bundled
├── launchpad             # site: sign-in, plus one button per app
│   └── launchpad.js      # queries the backend and draws the buttons
├── openhr                # site: sign-in
├── openteam              # site: sign-in
├── toggle.sh             # sends one of two preset app lists to the backend
├── mops.toml             # Motoko toolchain, dependencies and the backend entry
└── backend               # the launchpad-backend canister (Motoko)
    ├── main.mo
    └── launchpad-backend.did
```

The build step of each frontend copies its own directory and `shared/` into
`dist/<name>`, which is what the asset sync uploads.

## Prerequisites

- [icp-cli](https://cli.internetcomputer.org)
- [mops](https://mops.one/docs/install) and `ic-wasm`, for the Motoko backend
  (both come with the icp-cli installation). `mops` installs the Motoko compiler
  version pinned in `mops.toml`.
- `bash` and `curl`, for `toggle.sh`.

The certified-assets wasms and both sync plugins are downloaded by `icp` from
their GitHub releases and checked against the hashes in `icp.yaml`.

## Run it

```sh
icp network start -d
icp deploy
```

The local network's gateway listens on port 8000, so nothing else may be using
that port (another project's local network included). The network is started with
Internet Identity (`ii: true` in `icp.yaml`), served at
`http://id.ai.localhost:8000`. The deploy prints, for each frontend, the three
files the JavaScript step wrote:

```
[openhr] openhr: ic-domains openhr.local.localhost:8000
[openhr] openhr: ii-derivation-origin http://launchpad.local.localhost:8000
[openhr] openhr: ii-alternative-origins http://openhr.local.localhost:8000
```

Open a frontend at the URL `icp deploy` prints, such as
`http://openhr.local.localhost:8000/`, and press *Sign in with Internet Identity*. To see the launchpad's buttons, send the backend an app list, and run
it again to switch to the other preset:

```sh
./toggle.sh
```

To look at the written files yourself, open `/.well-known/ic-domains`,
`/.well-known/ii-derivation-origin` or `/.well-known/ii-alternative-origins` on
any frontend.

Stop the network when you're done:

```sh
icp network stop
```

### Which URL to open

Internet Identity checks a derivation origin by fetching the launchpad's
`/.well-known/ii-alternative-origins`, and refuses the sign-in unless the page's
own origin is listed there. So a frontend shares the launchpad's principal only
when opened at the origin the sync step wrote:

- locally, `http://<canister-name>.local.localhost:8000/`, which is what
  `icp deploy` prints and where the launchpad's buttons lead. At
  `http://<canister-id>.localhost:8000/` Internet Identity answers *Unverified
  origin*.
- on mainnet (`icp deploy -e ic`), `https://<canister-id>.icp.net/`. At any other
  URL, such as `<canister-id>.icp0.io`, Internet Identity refuses the sign-in.

## Changing the frontends

To add a frontend, add its canister to `icp.yaml` like `openhr`, and add its name
to the `frontends` field of every JavaScript sync step. The `launcher` field names
the canister the others derive against.

## The vendored SDK

`shared/vendor/icp-sdk.js` is the ICP JavaScript SDK
([`@icp-sdk/core`](https://www.npmjs.com/package/@icp-sdk/core) 6.1.4 and
[`@icp-sdk/auth`](https://www.npmjs.com/package/@icp-sdk/auth) 11.3.0), bundled
into one file so that the example needs no Node.js and no build step of its own.
It is generated, not written by hand. To rebuild it, in an empty directory:

```sh
npm install @icp-sdk/core@6.1.4 @icp-sdk/auth@11.3.0 esbuild
cat > entry.js <<'JS'
export { Actor, HttpAgent } from "@icp-sdk/core/agent";
export { safeGetCanisterEnv } from "@icp-sdk/core/agent/canister-env";
export { AuthClient } from "@icp-sdk/auth/client";
JS
npx esbuild entry.js --bundle --format=esm --minify --target=es2022 \
  --legal-comments=inline --outfile=icp-sdk.js
```

Then put the comment line from the top of the current file back at the top of the
new one, with the versions updated. A real project would install the SDK with its
package manager and let its bundler do this.

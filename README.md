# One Internet Identity sign-in across several canisters

Three frontends (`launchpad`, `openhr`, `openteam`) and a backend. A person who
signs in with Internet Identity on any frontend gets the same principal on all of
them, because every frontend derives its principals for the launchpad's origin.
And they sign in once: a frontend opened afterwards asks Internet Identity for
that same sign-in without showing anything.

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
  writes four files with `upload_assets`, the first three in the formats certified-assets'
  `on_config_update` uses (see
  [certified-assets#156](https://github.com/dfinity/certified-assets/pull/156)),
  without anyone having to call `on_config_update`:

  | File | `launchpad` | `openhr`, `openteam` |
  |---|---|---|
  | `/.well-known/ic-domains` | its own domain | its own domain |
  | `/.well-known/ii-derivation-origin` | the launchpad's origin | the launchpad's origin |
  | `/.well-known/ii-alternative-origins` | its own origin, then every other frontend's | its own origin |
  | `/.well-known/ii-auth-callbacks` | its own `/reauth.html` | its own `/reauth.html` |

  Every domain is `<canister-id>.icp.net`, and every origin
  `https://<canister-id>.icp.net`, in every environment, a local network included.

  `ii-alternative-origins` is served with `Access-Control-Allow-Origin: *`, since
  Internet Identity fetches it.
- **A sign-in widget on every page.** [`shared/auth.js`](shared/auth.js) adds a
  *Sign in with Internet Identity* button and a read-only box showing the signed-in
  principal. It reads the page's own `/.well-known/ii-derivation-origin` and passes
  it to the `AuthClient` as the derivation origin.
- **Signing in once.** A page that holds no sign-in sends the person to
  [`shared/reauth.html`](shared/reauth.html), which asks Internet Identity for
  the sign-in it already keeps for the app, with `prompt: "none"` over the
  redirect transport, and comes straight back. See
  [Signing in once](#signing-in-once).
- **Keeping the written files across deploys.** Each site lists the four files in
  `_preserve`, so the asset sync of the next deploy does not delete them before the
  JavaScript step writes them again.
- **A launchpad drawn from a backend.** `launchpad-backend` is a small Motoko
  canister ([`backend/main.mo`](backend/main.mo)), built with the
  `@dfinity/motoko` recipe from its entry in `mops.toml`. On every deploy the
  launchpad's JavaScript sync step also sends it the list of apps: each
  frontend's name and icon from [`sync/apps.json`](sync/apps.json), and its
  domain. It keeps the list across upgrades, and the launchpad page draws one
  button per app from it.
- **Buttons that follow the engine's domains.** On a cloud engine the operator
  calls `on_config_update` on every canister of the app after each change, the
  backend included. The backend takes each listed app's domains from it, so an
  app given a custom domain in the console opens at that domain from the
  launchpad, with no deploy. It accepts the call from its own controllers and
  from a controller of the launchpad, which the operator is.

## What the bundle is on a cloud engine

[`icp_appmanifest.yaml`](icp_appmanifest.yaml) says what these canisters are
once the bundle is installed on a cloud engine (Open Cloud): three apps
(`launchpad`, `openhr`, `openteam`), the suite they form, and `launchpad` as the
app the others sign in through. `icp project bundle` copies the file into the
bundle, and the console reads it at install.

Without it the engine has no record of which canister the apps sign in
through. Its operator sends every recorded canister a config
(`on_config_update`), and with nothing to go by that config gives each frontend
its own address, replacing what the sync step wrote: the three apps then show
three different principals.

The suite key in the file is a suggestion the person installing can change.

## Project structure

```
.
├── icp.yaml              # the four canisters and their sync steps
├── icp_appmanifest.yaml  # the apps, the suite and its sign-in app, for a cloud engine
├── sync
│   ├── well-known.js     # the quickjs sync step: writes the .well-known files,
│   │                     # and sends the backend the app list
│   └── apps.json         # each app's display name and icon
├── shared                # copied into every frontend at build time
│   ├── auth.js           # the sign-in button and principal box
│   ├── session.js        # how a client is built, shared by auth.js and reauth.js
│   ├── reauth.html       # the page a silent sign-in runs on and returns to
│   ├── reauth.js
│   ├── auth.css
│   └── vendor/icp-sdk.js # the ICP JavaScript SDK, pre-bundled
├── launchpad             # site: sign-in, plus one button per app
│   └── launchpad.js      # queries the backend and draws the buttons
├── openhr                # site: sign-in
├── openteam              # site: sign-in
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
[openhr] openhr: ic-domains <openhr-id>.icp.net
[openhr] openhr: ii-derivation-origin https://<launchpad-id>.icp.net
[openhr] openhr: ii-alternative-origins https://<openhr-id>.icp.net
```

and, for the launchpad, the app list it sent the backend:

```
[launchpad] launchpad: sent launchpad-backend 3 apps: OpenHR, OpenTeam, Launchpad
```

Open a frontend at the URL `icp deploy` prints, such as
`http://launchpad.local.localhost:8000/`, and press *Sign in with Internet
Identity*. The launchpad also shows a button for each of the other apps. To
rename an app or change its icon, edit `sync/apps.json` and deploy again.

To look at the written files yourself, open `/.well-known/ic-domains`,
`/.well-known/ii-derivation-origin` or `/.well-known/ii-alternative-origins` on
any frontend.

Stop the network when you're done:

```sh
icp network stop
```

### Shared principals only on mainnet

Internet Identity checks a derivation origin by fetching the launchpad's
`/.well-known/ii-alternative-origins` from `https://<launchpad-id>.icp.net`, and
refuses the sign-in unless the page's own origin is listed there.

- On mainnet (`icp deploy -e ic`), open the frontends at
  `https://<canister-id>.icp.net/`: all three show the same principal. At any
  other URL, such as `<canister-id>.icp0.io`, Internet Identity refuses the
  sign-in.
- On a local network the `.icp.net` names do not resolve, so the files are
  written but cannot be verified. `auth.js` therefore passes no derivation origin
  locally: each frontend signs in for its own origin and shows a principal of its
  own.

### Signing in once

The same principal is not yet a single sign-in: each frontend is its own origin
and holds its own credential. Three things make one sign-in serve all of them.

1. **The sign-in is kept.** Every client is built with `resumable: true`
   ([`shared/session.js`](shared/session.js)), which asks Internet Identity to
   keep the sign-in so that it can answer for it again without the person.
2. **A frontend without a sign-in asks silently.** On load,
   [`shared/auth.js`](shared/auth.js) sends such a page to `/reauth.html`, once
   per tab. [`shared/reauth.js`](shared/reauth.js) builds a second client with
   `transport: "redirect"` and `prompt: "none"` and calls `signIn`: Internet
   Identity returns a credential for the kept sign-in, or says that it needs the
   person, and the page goes back to where it came from. Signed in, or with the
   sign-in button as before. The launchpad's buttons pass on who is signed in
   (`?hint=<principal>`), so the answer is for that account.
3. **Each origin declares the page Internet Identity returns to.** The sync step
   writes `/.well-known/ii-auth-callbacks` on every frontend, listing its own
   `https://<canister-id>.icp.net/reauth.html`. A sign-in over the redirect
   transport is delivered only to a declared callback.

Signing out on any frontend ends the kept sign-in, so no other frontend can
resume it. A frontend that is already open keeps its own credential until it is
signed out there or the credential expires: these origins share no storage, so
one cannot tell the others.

Limits:

- **A custom domain signs in with the button.** Only the `.icp.net` address is
  declared in `ii-auth-callbacks`, and `auth.js` checks the declaration before
  it leaves the page, since an undeclared callback is a sign-in that never comes
  back. On a cloud engine nothing adds a domain to that file yet.
- **Not on a local network**, where the page passes no derivation origin and
  every frontend has a principal of its own.

### Sharing the principal on a local network

A local network can serve the frontends at an origin Internet Identity can
verify: `http://<canister-id>.localhost:8000`. (The local gateway does not serve
`<canister-id>.local.localhost`; it does serve `<canister-name>.local.localhost`,
which works the same way if you prefer names.) To share the launchpad's
principal locally, make the files name those origins and let the pages use them:

1. **`sync/well-known.js`**: write local origins for any environment but `ic`.
   Replace the `DOMAIN_SUFFIX` line with:

   ```js
   const isIc = environment === "ic";
   const DOMAIN_SUFFIX = isIc ? "icp.net" : "localhost:8000";
   const SCHEME = isIc ? "https" : "http";
   ```

   and use `${SCHEME}://` in place of `https://` in `derivationOrigin` and
   `alternativeOrigins`. The port is the gateway port fixed in `icp.yaml`.
2. **`shared/auth.js`**: delete the `if (isLocalNetwork) return undefined;` line
   in `derivationOrigin()`, so the pages pass the derivation origin locally too.
3. **`launchpad/launchpad.js`**: have `canisterUrl()` return
   `` `${location.protocol}//${canisterId}.localhost${port}/` `` on a local
   network, so the buttons lead to the listed origins.
4. Deploy again, and open the frontends at `http://<canister-id>.localhost:8000/`
   (`icp canister status <name> --id-only` gives the id), not at the
   `<name>.local.localhost` URLs `icp deploy` prints.

The launchpad's `ii-alternative-origins` then lists
`http://<canister-id>.localhost:8000` for every frontend, and all three show the
same principal. A page opened at an origin that is not listed, such as
`http://openhr.local.localhost:8000/`, gets *Unverified origin* from Internet
Identity.

## The same suite as one project per app

[`suite-layout/`](suite-layout) holds the same three apps laid out the way a
larger suite is: one project per app.

```
suite-layout
├── icp.yaml               # the Launchpad's project and the workspace root;
│                          # lists the two apps below as dependencies
├── icp_appmanifest.yaml   # the suite: its apps, and the app people sign in through
├── mops.toml
├── sync/apps.json
└── apps
    ├── openhr/icp.yaml    # one canister, named `frontend`
    └── openteam/icp.yaml  # one canister, named `frontend`
```

It builds from the sources one directory up (`launchpad/`, `openhr/`,
`openteam/`, `shared/`, `backend/`, `sync/well-known.js`), so nothing is
copied into the repository twice.

```bash
cd suite-layout
icp project bundle -o sso-suite-layout.icp
```

What differs from the single project:

- **Names.** A canister of the root project keeps its name (`launchpad`). A
  canister of a project under `apps/` is `<path>:<name>`, for example
  `apps/openhr:frontend`. The manifest and the launchpad's sync step use those
  names.
- **Each app's project knows only itself.** Its sync step cannot write "sign in
  through the launchpad", so it writes the app's own address. After a plain
  `icp deploy` the launchpad lists the apps, and each app still has its own
  principal.
- **The engine joins them.** On a cloud engine the manifest's `suite.signIn`
  says who everyone signs in through, and the engine's operator sends that to
  every canister. Installed through the console, that happens at install. From
  a terminal it is one call after `icp deploy`, with the manifest's content and
  the ids the deploy printed:

  ```bash
  icp canister call <operator id> applyManifest '(record {
    suite = opt record { key = opt "sso-suite-layout"; name = opt "SSO suite layout"; sign_in = opt "launchpad" };
    apps = opt vec {
      record { key = opt "launchpad"; name = opt "Launchpad"; main = opt "launchpad";
        canisters = opt vec {
          record { name = opt "launchpad"; label = opt "Frontend"; canister_id = opt principal "<launchpad id>" };
          record { name = opt "launchpad-backend"; label = opt "Backend"; canister_id = opt principal "<backend id>" } } };
      record { key = opt "openhr"; name = opt "OpenHR"; icon_path = opt "/icon.svg"; main = opt "apps/openhr:frontend";
        canisters = opt vec {
          record { name = opt "apps/openhr:frontend"; label = opt "Frontend"; canister_id = opt principal "<openhr id>" } } };
      record { key = opt "openteam"; name = opt "OpenTeam"; icon_path = opt "/icon.svg"; main = opt "apps/openteam:frontend";
        canisters = opt vec {
          record { name = opt "apps/openteam:frontend"; label = opt "Frontend"; canister_id = opt principal "<openteam id>" } } };
    };
  })'
  ```

Two things to know when changing it:

- A bundle takes no file from outside its project, so each project's build
  copies `sync/well-known.js` into itself. The copies are not committed.
- Every project under `apps/` has to declare each environment the workspace
  deploys to, besides the ones `icp` knows on its own.

## Changing the frontends

To add a frontend, add its canister to `icp.yaml` like `openhr`, and add its name
to the `frontends` field of every JavaScript sync step. The `launcher` field names
the canister the others derive against. Give it a name and an icon in `sync/apps.json`
for its launchpad button.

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
export { Principal } from "@icp-sdk/core/principal";
export { AuthClient, InteractionRequiredError } from "@icp-sdk/auth/client";
JS
npx esbuild entry.js --bundle --format=esm --minify --target=es2022 \
  --legal-comments=inline --outfile=icp-sdk.js
```

Then put the comment line from the top of the current file back at the top of the
new one, with the versions updated. A real project would install the SDK with its
package manager and let its bundler do this.

#!/usr/bin/env bash
# Sends one of two preset configs to launchpad-backend, by calling its
# `on_config_update`. The launchpad page draws one button per app from it. Run
# it again to send the other preset.
#
# The frontends' own `.well-known` files are not set here: the second sync step
# of each (`sync/well-known.js`) writes them on every deploy.
#
# Run `icp network start -d` and `icp deploy` first; see README.md.
set -euo pipefail
cd "$(dirname "$0")"

# Every call names the backend's interface file, so the arguments are typed
# by it rather than guessed from their text, which goes wrong for a list whose
# entries differ in shape, such as one `icon = opt "..."` next to one
# `icon = null`.
BACKEND_DID=backend/launchpad-backend.did

openhr=$(icp canister status openhr --id-only)
openteam=$(icp canister status openteam --id-only)
launchpad=$(icp canister status launchpad --id-only)

# The local gateway serves each canister at `<canister-id>.localhost:<port>`.
# The icons are files the canisters themselves serve, so their URLs need it.
gateway=$(icp network status --json | sed -n 's/.*"gateway_url" *: *"\([^"]*\)".*/\1/p')
gateway=${gateway%/}
if [[ -z "$gateway" ]]; then
  echo "could not read the gateway URL from \`icp network status --json\`" >&2
  exit 1
fi
url() { echo "${gateway/:\/\//://$1.}"; }
# The domain each frontend has on a local network, as `sync/well-known.js`
# writes it: `<canister-name>.local.localhost:<port>`.
host_port=${gateway#*://}
domain() { echo "$1.local.${host_port/127.0.0.1/localhost}"; }

# The backend holds the last config sent, so it knows which preset is live.
current=$(icp canister call --candid "$BACKEND_DID" --query launchpad-backend list_canisters '()')
if [[ "$current" == *'"OpenHR"'* ]]; then preset=b; else preset=a; fi

case "$preset" in
  a)
    config="(vec {
      record { principal \"$openhr\"; record {
        domains = opt vec { \"$(domain openhr)\" };
        name = opt \"OpenHR\";
        icon = opt \"$(url "$openhr")/icon.svg\";
      } };
      record { principal \"$openteam\"; record {
        domains = opt vec { \"$(domain openteam)\" };
        name = opt \"OpenTeam\";
        icon = opt \"$(url "$openteam")/icon.svg\";
      } };
      record { principal \"$launchpad\"; record {
        domains = opt vec { \"$(domain launchpad)\" };
        name = opt \"Launchpad\";
        icon = null;
      } };
    })"
    ;;
  b)
    # openteam loses its domains and its icon here: an empty list, which the
    # launchpad shows as \"no custom domain\", and no icon, which it draws a
    # placeholder for.
    config="(vec {
      record { principal \"$openhr\"; record {
        domains = opt vec { \"$(domain openhr)\" };
        name = opt \"People & HR\";
        icon = opt \"$(url "$openhr")/icon-alt.svg\";
      } };
      record { principal \"$openteam\"; record {
        domains = opt vec {};
        name = opt \"Team Directory\";
        icon = null;
      } };
      record { principal \"$launchpad\"; record {
        domains = opt vec { \"$(domain launchpad)\" };
        name = opt \"App Launcher\";
        icon = null;
      } };
    })"
    ;;
esac

echo "Sending preset $preset to launchpad-backend."
icp canister call --candid "$BACKEND_DID" launchpad-backend on_config_update "$config" >/dev/null

echo
echo "The launchpad shows the new names: http://$(domain launchpad)/"

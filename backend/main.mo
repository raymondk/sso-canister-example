// The launchpad's backend canister.
//
// The launchpad's sync step (`sync/well-known.js`) sends it, through
// `on_config_update`, a map of the apps with their names, icons and domains. It keeps the whole map, so the launchpad page
// can list every app.

import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Set "mo:core/Set";

persistent actor {
  // One app's entry in a config update. Every field is optional.
  type CanisterConfig = {
    domains : ?[Text];
    name : ?Text;
    icon : ?Text;
  };

  // A map from canister id to that canister's config, kept as a list so the
  // launchpad shows the apps in the order they were sent.
  type ConfigUpdate = [(Principal, CanisterConfig)];

  // Stable, so the list survives an upgrade.
  var config : ConfigUpdate = [];

  // Replaces the stored map. This canister needs no entry of its own: it is the
  // listing, not one of the apps listed.
  public shared ({ caller }) func on_config_update(update : ConfigUpdate) : async () {
    if (not Principal.isController(caller)) {
      Runtime.trap("only a controller may update the config");
    };
    let seen = Set.empty<Principal>();
    for ((canisterId, _) in update.vals()) {
      if (Set.contains(seen, Principal.compare, canisterId)) {
        Runtime.trap("more than one entry for canister " # Principal.toText(canisterId));
      };
      Set.add(seen, Principal.compare, canisterId);
    };
    config := update;
  };

  // The stored map, in the order it was sent.
  public query func list_canisters() : async ConfigUpdate {
    config;
  };
};

// The launchpad's backend canister.
//
// The launchpad's sync step (`sync/well-known.js`) sends it, through
// `set_apps`, a map of the apps with their names, icons and domains. It keeps
// the whole map, so the launchpad page can list every app.
//
// On an Open Cloud engine the list then follows the engine: its operator
// calls `on_config_update` on every canister of an app after each change, and
// this canister takes each listed app's domains from it, so a custom domain
// added in the console shows on the launchpad without a deploy.

import Array "mo:core/Array";
import Debug "mo:core/Debug";
import Error "mo:core/Error";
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
  public shared ({ caller }) func set_apps(update : ConfigUpdate) : async () {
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

  // One canister's entry as an Open Cloud engine's operator sends it. Only
  // the fields used here are declared: Candid drops the others.
  type EngineCanisterConfig = {
    canister_id : Principal;
    // Bare hostnames: the canister's custom domains first, then its own
    // `<canister-id>.icp.net`.
    domains : [Text];
  };

  type EngineConfigResult = {
    #Ok;
    #Err : { code : Text; message : Text };
  };

  // The management canister, for the one question asked of it below.
  let ic : actor {
    canister_info : { canister_id : Principal; num_requested_changes : ?Nat64 } -> async {
      controllers : [Principal];
    };
  } = actor "aaaaa-aa";

  // Why `caller` may not send the engine's config, or `null` if it may. This
  // canister's own controllers may. So may a controller of the launchpad
  // frontend, which the engine's operator is: it joins the controllers of the
  // asset canisters it configures, and not those of a backend. The launchpad's
  // id comes from the `PUBLIC_CANISTER_ID:launchpad` variable every deploy sets.
  func configRefusal<system>(caller : Principal) : async ?Text {
    if (Principal.isController(caller)) return null;
    let ?launchpad = Runtime.envVar<system>("PUBLIC_CANISTER_ID:launchpad") else {
      return ?"this canister does not know the launchpad's id";
    };
    try {
      let info = await ic.canister_info({
        canister_id = Principal.fromText(launchpad);
        num_requested_changes = ?0;
      });
      if (Array.any<Principal>(info.controllers, func(c) = c == caller)) null else {
        ?"only a controller of this canister or of the launchpad may send the config";
      };
    } catch (e) {
      ?("could not read the launchpad's controllers: " # Error.message(e));
    };
  };

  // The engine's config for the app: the domains each canister is served at
  // now. An app this canister lists takes its domains from it. Its name and
  // icon stay as `set_apps` gave them (the engine sends the bundle's name for
  // every canister), and canisters it does not list are not added.
  public shared ({ caller }) func on_config_update(update : [(Text, EngineCanisterConfig)]) : async EngineConfigResult {
    switch (await configRefusal<system>(caller)) {
      case (?message) {
        Debug.print("on_config_update from " # Principal.toText(caller) # " refused: " # message);
        return #Err({ code = "APP-001"; message });
      };
      case null ();
    };
    config := Array.map<(Principal, CanisterConfig), (Principal, CanisterConfig)>(
      config,
      func((canisterId, app)) {
        switch (Array.find<(Text, EngineCanisterConfig)>(update, func((_, c)) = c.canister_id == canisterId)) {
          case (?(_, sent)) (canisterId, { app with domains = ?sent.domains });
          case null (canisterId, app);
        };
      },
    );
    #Ok;
  };

  // The stored map, in the order it was sent.
  public query func list_canisters() : async ConfigUpdate {
    config;
  };
};

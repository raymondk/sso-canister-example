//! The launchpad's backend canister.
//!
//! `toggle.sh` sends it, through `on_config_update`, a map of the apps with
//! their names, icons and domains. It keeps the whole map, so the launchpad page
//! can list every app.

use candid::{CandidType, Principal};
use ic_cdk::api::{is_controller, msg_caller, trap};
use ic_cdk::{query, update};
use serde::Deserialize;
use std::cell::RefCell;
use std::collections::BTreeSet;

/// One app's entry in a config update. Every field is optional.
#[derive(Clone, Debug, PartialEq, Eq, CandidType, Deserialize)]
pub struct CanisterConfig {
    pub domains: Option<Vec<String>>,
    pub name: Option<String>,
    pub icon: Option<String>,
}

/// A map from canister id to that canister's config, kept as a list so the
/// launchpad shows the apps in the order they were sent.
type ConfigUpdate = Vec<(Principal, CanisterConfig)>;

thread_local! {
    static CONFIG: RefCell<ConfigUpdate> = const { RefCell::new(Vec::new()) };
}

/// Replaces the stored map. This canister needs no entry of its own: it is the
/// listing, not one of the apps listed.
#[update]
fn on_config_update(config: ConfigUpdate) {
    if !is_controller(&msg_caller()) {
        trap("only a controller may update the config");
    }
    let mut seen = BTreeSet::new();
    for (canister_id, _) in &config {
        if !seen.insert(*canister_id) {
            trap(format!("more than one entry for canister {canister_id}"));
        }
    }
    CONFIG.with_borrow_mut(|stored| *stored = config);
}

#[query]
fn list_canisters() -> ConfigUpdate {
    CONFIG.with_borrow(Clone::clone)
}

ic_cdk::export_candid!();

#[test]
fn candid_interface_matches_the_did_file() {
    use candid_parser::utils::{CandidSource, service_equal};
    use std::path::PathBuf;

    let did =
        PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("launchpad-backend.did");
    service_equal(
        CandidSource::Text(&__export_service()),
        CandidSource::File(did.as_path()),
    )
    .expect("the canister's interface differs from launchpad-backend.did");
}

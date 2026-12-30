//! Refresh token di brankas OS: Windows Credential Manager, atau di Android berkas yang dienkripsi dengan kunci
//! Keystore. Perintahnya sinkron supaya selalu berurutan di satu thread, seperti yang dituntut Credential Manager.
//!
//! Galat dikembalikan tanpa rincian: frontend cukup tahu bahwa pengguna harus masuk lagi.

use keyring_core::{Entry, Error, Result as VaultResult, get_default_store, set_default_store};
use tauri::AppHandle;

const USER: &str = "refresh-token";

#[cfg(windows)]
fn open(service: &str) -> VaultResult<Entry> {
    use std::collections::HashMap;
    if get_default_store().is_none() {
        set_default_store(windows_native_keyring_store::Store::new()?);
    }
    // "Local": token tidak ikut profil Windows yang dipakai di komputer lain.
    Entry::new_with_modifiers(service, USER, &HashMap::from([("persistence", "Local")]))
}

#[cfg(target_os = "android")]
fn open(service: &str) -> VaultResult<Entry> {
    use android_native_keyring_store::Store;
    if get_default_store().is_none() {
        // Berkas yang ikut pindah ke ponsel baru tidak membawa kuncinya, jadi tidak akan pernah terbaca lagi.
        let store = Store::new().or_else(|_| {
            Store::delete(&Default::default())?;
            Store::new()
        })?;
        set_default_store(store);
    }
    Entry::new(service, USER)
}

#[cfg(not(any(windows, target_os = "android")))]
fn open(_service: &str) -> VaultResult<Entry> {
    Err(Error::NoDefaultStore)
}

fn read(service: &str) -> VaultResult<Option<String>> {
    match open(service)?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(Error::NoEntry) => Ok(None),
        Err(error) => Err(error),
    }
}

fn clear(service: &str) -> VaultResult<()> {
    match open(service)?.delete_credential() {
        Err(Error::NoEntry) => Ok(()),
        result => result,
    }
}

#[tauri::command]
pub fn vault_read(app: AppHandle) -> Result<Option<String>, ()> {
    read(&app.config().identifier).map_err(drop)
}

#[tauri::command]
pub fn vault_write(app: AppHandle, token: String) -> Result<(), ()> {
    open(&app.config().identifier)
        .and_then(|entry| entry.set_password(&token))
        .map_err(drop)
}

#[tauri::command]
pub fn vault_clear(app: AppHandle) -> Result<(), ()> {
    clear(&app.config().identifier).map_err(drop)
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn token_tersimpan_diganti_lalu_terhapus() {
        let service = format!("apotek-uji-{}", std::process::id());
        assert_eq!(read(&service).unwrap(), None);
        for token in ["token-pertama", "token-kedua"] {
            open(&service).unwrap().set_password(token).unwrap();
            assert_eq!(read(&service).unwrap().as_deref(), Some(token));
        }
        clear(&service).unwrap();
        clear(&service).unwrap();
        assert_eq!(read(&service).unwrap(), None);
    }
}

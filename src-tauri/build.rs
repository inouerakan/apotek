fn main() {
    // Android 15 ke atas bisa memakai halaman memori 16 KB; NDK di bawah r28 masih membangun untuk 4 KB.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
    }
    tauri_build::build()
}

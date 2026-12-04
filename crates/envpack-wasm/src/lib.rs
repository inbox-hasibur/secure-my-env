//! WebAssembly bindings for `envpack-core`.

use wasm_bindgen::prelude::*;

/// Returns the current `envpack-core` version string.
#[wasm_bindgen]
pub fn version() -> String {
    envpack_core::VERSION.to_string()
}

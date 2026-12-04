//! PyO3 native extension module exposing `secure-my-env-core` as `secure_my_env._native`.

use secure_my_env_core::{
    EnvDiff, MergeStrategy, PASSPHRASE_TIP, VERSION, diff_env as core_diff_env,
    ensure_gitignore_rules, merge_env as core_merge_env, normalize_pasted_env, pack, pull, push,
    unpack,
};
use pyo3::{
    exceptions::PyValueError,
    prelude::*,
    types::{PyBytes, PyDict},
};

fn parse_strategy(strategy: &str) -> PyResult<MergeStrategy> {
    match strategy.trim().to_ascii_lowercase().as_str() {
        "overwrite" => Ok(MergeStrategy::Overwrite),
        "merge" => Ok(MergeStrategy::MergeAddNewOnly),
        "skip" => Ok(MergeStrategy::Skip),
        other => Err(PyValueError::new_err(format!(
            "invalid merge strategy '{other}': expected 'overwrite', 'merge', or 'skip'"
        ))),
    }
}

fn diff_to_pydict(py: Python<'_>, diff: &EnvDiff) -> PyResult<Py<PyDict>> {
    let dict = PyDict::new(py);
    dict.set_item("added", &diff.added)?;
    dict.set_item("unchanged", &diff.unchanged)?;

    let mut conflicts = Vec::with_capacity(diff.conflicting.len());
    for item in &diff.conflicting {
        let entry = PyDict::new(py);
        entry.set_item("key", &item.key)?;
        entry.set_item("local_value", &item.local_value)?;
        entry.set_item("incoming_value", &item.incoming_value)?;
        conflicts.push(entry);
    }
    dict.set_item("conflicting", conflicts)?;
    Ok(dict.unbind())
}

#[pyfunction]
fn version() -> &'static str {
    VERSION
}

#[pyfunction]
fn passphrase_tip() -> &'static str {
    PASSPHRASE_TIP
}

#[pyfunction]
fn normalize_pasted(text: &str) -> String {
    normalize_pasted_env(text)
}

#[pyfunction]
fn push_env(py: Python<'_>, plaintext: &str, passphrase: &str) -> PyResult<Py<PyBytes>> {
    let encrypted =
        push(plaintext, passphrase).map_err(|err| PyValueError::new_err(err.to_string()))?;
    Ok(PyBytes::new(py, &encrypted).unbind())
}

#[pyfunction]
fn pull_env(data: &[u8], passphrase: &str) -> PyResult<String> {
    let decrypted =
        pull(data, passphrase).map_err(|err| PyValueError::new_err(err.to_string()))?;
    Ok(decrypted.to_string())
}

#[pyfunction]
fn pack_env(py: Python<'_>, plaintext: &str, passphrase: &str) -> PyResult<Py<PyBytes>> {
    let encrypted =
        pack(plaintext, passphrase).map_err(|err| PyValueError::new_err(err.to_string()))?;
    Ok(PyBytes::new(py, &encrypted).unbind())
}

#[pyfunction]
fn unpack_env(data: &[u8], passphrase: &str) -> PyResult<String> {
    let decrypted =
        unpack(data, passphrase).map_err(|err| PyValueError::new_err(err.to_string()))?;
    Ok(decrypted.to_string())
}

#[pyfunction]
fn diff_env(py: Python<'_>, local: &str, incoming: &str) -> PyResult<Py<PyDict>> {
    let diff = core_diff_env(local, incoming);
    diff_to_pydict(py, &diff)
}

#[pyfunction]
fn merge_env(py: Python<'_>, local: &str, incoming: &str, strategy: &str) -> PyResult<Py<PyDict>> {
    let parsed_strategy = parse_strategy(strategy)?;
    let merged = core_merge_env(local, incoming, parsed_strategy);
    let dict = PyDict::new(py);
    dict.set_item("content", merged.content)?;
    dict.set_item("applied", merged.applied)?;
    dict.set_item("diff", diff_to_pydict(py, &merged.diff)?)?;
    Ok(dict.unbind())
}

#[pyfunction]
#[pyo3(signature = (existing=None))]
fn ensure_gitignore(py: Python<'_>, existing: Option<&str>) -> PyResult<Py<PyDict>> {
    let update = ensure_gitignore_rules(existing);
    let dict = PyDict::new(py);
    dict.set_item("content", update.content)?;
    dict.set_item("changed", update.changed)?;
    dict.set_item("added_rules", update.added_rules)?;
    Ok(dict.unbind())
}

#[pymodule]
fn _native(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(version, m)?)?;
    m.add_function(wrap_pyfunction!(passphrase_tip, m)?)?;
    m.add_function(wrap_pyfunction!(normalize_pasted, m)?)?;
    m.add_function(wrap_pyfunction!(push_env, m)?)?;
    m.add_function(wrap_pyfunction!(pull_env, m)?)?;
    m.add_function(wrap_pyfunction!(pack_env, m)?)?;
    m.add_function(wrap_pyfunction!(unpack_env, m)?)?;
    m.add_function(wrap_pyfunction!(diff_env, m)?)?;
    m.add_function(wrap_pyfunction!(merge_env, m)?)?;
    m.add_function(wrap_pyfunction!(ensure_gitignore, m)?)?;
    Ok(())
}

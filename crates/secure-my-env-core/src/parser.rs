//! Lossless `.env` parser and paste-input normalizer.

use std::collections::HashSet;

/// A single logical item within a `.env` document, preserving original source text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EnvLine {
    /// Blank or whitespace-only line.
    Blank,
    /// Full-line comment starting with `#` (preserving leading indentation).
    Comment(String),
    /// Parsed `KEY=VALUE` assignment (which may span multiple lines when quoted).
    Entry {
        /// Exact original line (or multi-line slice) from the input document.
        raw_line: String,
        /// Whether the entry carried an `export ` prefix.
        exported: bool,
        /// Variable name.
        key: String,
        /// Unquoted/unescaped variable value.
        value: String,
    },
    /// Unrecognized or malformed line preserved verbatim.
    Raw(String),
}

/// Lossless AST representation of a `.env` file.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EnvDocument {
    /// Ordered logical lines/entries in the document.
    pub lines: Vec<EnvLine>,
    trailing_newline: bool,
}

impl EnvDocument {
    /// Returns the effective value for `key` (last assignment wins, matching shell `.env` behavior).
    #[must_use]
    pub fn get(&self, key: &str) -> Option<&str> {
        self.lines.iter().rev().find_map(|line| match line {
            EnvLine::Entry {
                key: entry_key,
                value,
                ..
            } if entry_key == key => Some(value.as_str()),
            _ => None,
        })
    }

    /// Returns unique variable keys in order of first appearance.
    #[must_use]
    pub fn keys(&self) -> Vec<&str> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for line in &self.lines {
            if let EnvLine::Entry { key, .. } = line
                && seen.insert(key.as_str())
            {
                out.push(key.as_str());
            }
        }
        out
    }

    /// Returns unique `(key, raw_line)` pairs in order of appearance, keeping the effective value
    /// order if a key appears once (or its final raw line at first position if duplicated).
    pub(crate) fn effective_entries(&self) -> Vec<(&str, &str, &str)> {
        let mut result: Vec<(&str, &str, &str)> = Vec::new();
        for line in &self.lines {
            if let EnvLine::Entry {
                raw_line,
                key,
                value,
                ..
            } = line
            {
                if let Some(existing) = result.iter_mut().find(|(k, _, _)| *k == key.as_str()) {
                    *existing = (key.as_str(), value.as_str(), raw_line.as_str());
                } else {
                    result.push((key.as_str(), value.as_str(), raw_line.as_str()));
                }
            }
        }
        result
    }

    /// Reconstructs the `.env` document back into a string, preserving comments and formatting.
    #[must_use]
    pub fn to_env_string(&self) -> String {
        if self.lines.is_empty() {
            return String::new();
        }

        let mut out = String::new();
        for (idx, line) in self.lines.iter().enumerate() {
            if idx > 0 {
                out.push('\n');
            }
            match line {
                EnvLine::Blank => {}
                EnvLine::Comment(text) | EnvLine::Raw(text) => out.push_str(text),
                EnvLine::Entry { raw_line, .. } => out.push_str(raw_line),
            }
        }

        if self.trailing_newline {
            out.push('\n');
        }
        out
    }
}

/// Normalizes pasted `.env` content from CLI arguments or clipboard/editor paste boxes.
///
/// - Normalizes `\r\n` and `\r` to `\n`.
/// - When no actual newlines are present, converts unquoted literal `\n` escape sequences
///   (e.g. `"PORT=3000\\nAPI_KEY=abc"`) into real line breaks.
/// - Trims leading and trailing blank whitespace.
#[must_use]
pub fn normalize_pasted_env(input: &str) -> String {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed = normalized.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    if !trimmed.contains('\n') && trimmed.contains("\\n") {
        return expand_unquoted_literal_newlines(trimmed).trim().to_string();
    }

    trimmed.to_string()
}

/// Expands literal `\n` sequences outside quoted string literals.
fn expand_unquoted_literal_newlines(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    let mut in_single = false;
    let mut in_double = false;

    while let Some(ch) = chars.next() {
        if in_single {
            out.push(ch);
            if ch == '\'' {
                in_single = false;
            }
            continue;
        }

        if in_double {
            out.push(ch);
            if ch == '\\' {
                if let Some(next) = chars.next() {
                    out.push(next);
                }
            } else if ch == '"' {
                in_double = false;
            }
            continue;
        }

        match ch {
            '\'' => {
                in_single = true;
                out.push(ch);
            }
            '"' => {
                in_double = true;
                out.push(ch);
            }
            '\\' if chars.peek() == Some(&'n') => {
                chars.next();
                out.push('\n');
            }
            _ => out.push(ch),
        }
    }

    out
}

/// Parses `.env` text into a lossless [`EnvDocument`].
#[must_use]
pub fn parse_env(input: &str) -> EnvDocument {
    if input.is_empty() {
        return EnvDocument::default();
    }

    let normalized = input.replace("\r\n", "\n");
    let trailing_newline = normalized.ends_with('\n');
    let body = normalized.strip_suffix('\n').unwrap_or(&normalized);

    if body.is_empty() && trailing_newline {
        return EnvDocument {
            lines: vec![EnvLine::Blank],
            trailing_newline: true,
        };
    }

    let raw_lines: Vec<&str> = body.split('\n').collect();
    let mut lines = Vec::with_capacity(raw_lines.len());
    let mut idx = 0;

    while idx < raw_lines.len() {
        let line = raw_lines[idx];
        let trimmed = line.trim();

        if trimmed.is_empty() {
            lines.push(EnvLine::Blank);
            idx += 1;
            continue;
        }

        if trimmed.starts_with('#') {
            lines.push(EnvLine::Comment(line.to_string()));
            idx += 1;
            continue;
        }

        if let Some((entry, next_idx)) = try_parse_entry(&raw_lines, idx) {
            lines.push(entry);
            idx = next_idx;
        } else {
            lines.push(EnvLine::Raw(line.to_string()));
            idx += 1;
        }
    }

    EnvDocument {
        lines,
        trailing_newline,
    }
}

fn strip_export_prefix(trimmed_start: &str) -> (bool, &str) {
    if let Some(after) = trimmed_start.strip_prefix("export")
        && let Some(first) = after.chars().next()
        && first.is_ascii_whitespace()
    {
        return (true, after.trim_start());
    }
    (false, trimmed_start)
}

fn is_valid_env_key(key: &str) -> bool {
    !key.is_empty()
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'.' || b == b'-')
}

fn try_parse_entry(raw_lines: &[&str], start_idx: usize) -> Option<(EnvLine, usize)> {
    let first_line = raw_lines[start_idx];
    let (exported, after_export) = strip_export_prefix(first_line.trim_start());
    let eq_idx = after_export.find('=')?;
    let key = after_export[..eq_idx].trim();
    if !is_valid_env_key(key) {
        return None;
    }

    let after_eq = after_export[eq_idx + 1..].trim_start();
    if let Some(rest) = after_eq.strip_prefix('"') {
        let (value, raw_line, next_idx) = parse_double_quoted(raw_lines, start_idx, rest);
        return Some((
            EnvLine::Entry {
                raw_line,
                exported,
                key: key.to_string(),
                value,
            },
            next_idx,
        ));
    }

    if let Some(rest) = after_eq.strip_prefix('\'') {
        let (value, raw_line, next_idx) = parse_single_quoted(raw_lines, start_idx, rest);
        return Some((
            EnvLine::Entry {
                raw_line,
                exported,
                key: key.to_string(),
                value,
            },
            next_idx,
        ));
    }

    let value = strip_unquoted_inline_comment(after_eq).trim().to_string();
    Some((
        EnvLine::Entry {
            raw_line: first_line.to_string(),
            exported,
            key: key.to_string(),
            value,
        },
        start_idx + 1,
    ))
}

fn parse_double_quoted(
    raw_lines: &[&str],
    start_idx: usize,
    first_rest: &str,
) -> (String, String, usize) {
    let mut value = String::new();
    let mut raw_line = raw_lines[start_idx].to_string();
    let mut idx = start_idx;
    let mut segment = first_rest;

    loop {
        let mut chars = segment.chars();
        let mut closed = false;

        while let Some(ch) = chars.next() {
            match ch {
                '\\' => match chars.next() {
                    Some('"') => value.push('"'),
                    Some('\\') => value.push('\\'),
                    Some('n') => value.push('\n'),
                    Some('r') => value.push('\r'),
                    Some('t') => value.push('\t'),
                    Some('$') => value.push('$'),
                    Some(other) => {
                        value.push('\\');
                        value.push(other);
                    }
                    None => value.push('\\'),
                },
                '"' => {
                    closed = true;
                    break;
                }
                other => value.push(other),
            }
        }

        if closed || idx + 1 >= raw_lines.len() {
            return (value, raw_line, idx + 1);
        }

        idx += 1;
        value.push('\n');
        raw_line.push('\n');
        raw_line.push_str(raw_lines[idx]);
        segment = raw_lines[idx];
    }
}

fn parse_single_quoted(
    raw_lines: &[&str],
    start_idx: usize,
    first_rest: &str,
) -> (String, String, usize) {
    let mut value = String::new();
    let mut raw_line = raw_lines[start_idx].to_string();
    let mut idx = start_idx;
    let mut segment = first_rest;

    loop {
        if let Some(end_idx) = segment.find('\'') {
            value.push_str(&segment[..end_idx]);
            return (value, raw_line, idx + 1);
        }

        value.push_str(segment);
        if idx + 1 >= raw_lines.len() {
            return (value, raw_line, idx + 1);
        }

        idx += 1;
        value.push('\n');
        raw_line.push('\n');
        raw_line.push_str(raw_lines[idx]);
        segment = raw_lines[idx];
    }
}

fn strip_unquoted_inline_comment(raw: &str) -> &str {
    let mut prev_is_space = true;
    for (byte_idx, ch) in raw.char_indices() {
        if ch == '#' && prev_is_space {
            return &raw[..byte_idx];
        }
        prev_is_space = ch.is_whitespace();
    }
    raw
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_comments_exports_quotes_and_inline_comments() {
        let input = concat!(
            "# App config\n",
            "\n",
            "PORT=8080 # dev port\n",
            "export API_KEY=\"secret # with hash\"\n",
            "SINGLE='literal # hash and \\n'\n",
            "ESCAPED=\"line1\\nline2\\\"quoted\\\"\"\n",
            "URL=https://example.com/#frag\n",
            "EMPTY=\n",
        );

        let doc = parse_env(input);
        assert_eq!(doc.get("PORT"), Some("8080"));
        assert_eq!(doc.get("API_KEY"), Some("secret # with hash"));
        assert_eq!(doc.get("SINGLE"), Some("literal # hash and \\n"));
        assert_eq!(doc.get("ESCAPED"), Some("line1\nline2\"quoted\""));
        assert_eq!(doc.get("URL"), Some("https://example.com/#frag"));
        assert_eq!(doc.get("EMPTY"), Some(""));
        assert_eq!(
            doc.keys(),
            vec!["PORT", "API_KEY", "SINGLE", "ESCAPED", "URL", "EMPTY"]
        );
        assert_eq!(doc.to_env_string(), input);
    }

    #[test]
    fn parses_multiline_quoted_values_losslessly() {
        let input = concat!(
            "CERT=\"-----BEGIN CERT-----\n",
            "line-a\n",
            "line-b\n",
            "-----END CERT-----\"\n",
            "NEXT=ok\n",
        );

        let doc = parse_env(input);
        assert_eq!(
            doc.get("CERT"),
            Some("-----BEGIN CERT-----\nline-a\nline-b\n-----END CERT-----")
        );
        assert_eq!(doc.get("NEXT"), Some("ok"));
        assert_eq!(doc.to_env_string(), input);
    }

    #[test]
    fn normalizes_pasted_single_line_and_crlf_inputs() {
        assert_eq!(
            normalize_pasted_env("  A=1\\nB=2\\nC=\"hello\\nworld\"  "),
            "A=1\nB=2\nC=\"hello\\nworld\""
        );
        assert_eq!(
            normalize_pasted_env("\r\n  PORT=3000\r\n  HOST=localhost\r\n\r\n"),
            "PORT=3000\n  HOST=localhost"
        );
        assert_eq!(normalize_pasted_env("   \r\n  "), "");
    }

    #[test]
    fn preserves_malformed_lines_as_raw() {
        let input = "VALID=1\nnot a valid line\nALSO_VALID=2\n";
        let doc = parse_env(input);
        assert!(matches!(doc.lines[1], EnvLine::Raw(ref s) if s == "not a valid line"));
        assert_eq!(doc.get("VALID"), Some("1"));
        assert_eq!(doc.get("ALSO_VALID"), Some("2"));
        assert_eq!(doc.to_env_string(), input);
    }
}

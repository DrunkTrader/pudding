//! Pudding text rules, Rattle port (Rust dialect). Mirrors the core of ../engine.js.
//!
//! STATUS: not compiled with Rattle. Rattle builds only on x86-64 Linux (see README.md).
//! The same source IS compiled and tested with plain `rustc --test` (see README.md), so the
//! logic is checked; only the Rattle build and its proofs are outstanding.
//!
//! Scope: single-word fillers only. engine.js also drops phrase fillers ("you know", "sort of")
//! with a regex; Rattle's std has no regex, so those stay in JavaScript for now.
//!
//! The `.rs` extension selects Rattle's Rust dialect, so no `#![dialect(Rust)]` is needed.

/// Number of whitespace-separated words. Mirrors `words` in engine.js.
pub fn words(s: &str) -> usize {
    s.split_whitespace().count()
}

/// True for the single-word fillers engine.js strips: um+, uh+, uhm, erm (any case, optional trailing , or .).
fn is_filler(w: &str) -> bool {
    let core = w.trim_end_matches(|c: char| c == ',' || c == '.').to_lowercase();
    if core == "erm" || core == "uhm" {
        return true;
    }
    match core.strip_prefix('u') {
        Some(rest) => !rest.is_empty() && (rest.chars().all(|c| c == 'm') || rest.chars().all(|c| c == 'h')),
        None => false,
    }
}

/// Drop single-word fillers, collapse whitespace to single spaces, trim.
pub fn collapse(s: &str) -> String {
    let kept: Vec<&str> = s.split_whitespace().filter(|w| !is_filler(w)).collect();
    kept.join(" ")
}

/// Upper-case the first character.
pub fn capitalize_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => {
            let mut out: String = first.to_uppercase().collect();
            out.push_str(chars.as_str());
            out
        }
    }
}

/// End with a full stop unless the text already ends in `.`, `!` or `?`.
pub fn ensure_terminal(s: &str) -> String {
    match s.chars().last() {
        None => String::new(),
        Some('.') | Some('!') | Some('?') => s.to_string(),
        Some(_) => {
            let mut out = s.to_string();
            out.push('.');
            out
        }
    }
}

/// Basic clean-up with no AI: drop fillers, tidy spaces, capitalise, end the sentence.
/// Mirrors `basic` in engine.js for single-word fillers.
pub fn basic(s: &str) -> String {
    let c = collapse(s);
    if c.is_empty() {
        return c;
    }
    ensure_terminal(&capitalize_first(&c))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_words() {
        assert_eq!(words("  one  two\nthree "), 3);
        assert_eq!(words("   "), 0);
    }

    #[test]
    fn basic_drops_single_word_fillers_and_ends_sentence() {
        assert_eq!(basic("um send it tomorrow"), "Send it tomorrow.");
        assert_eq!(basic("uh, ummm so  ok"), "So ok.");
        assert_eq!(basic("  "), "");
        assert_eq!(basic("Already done!"), "Already done!");
    }

    #[test]
    fn real_words_that_look_like_fillers_survive() {
        assert_eq!(basic("umbrella and uhura"), "Umbrella and uhura.");
        assert_eq!(basic("the term is erm"), "The term is.");
    }
}

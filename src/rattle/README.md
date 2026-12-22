# Pudding in Rattle

[Rattle](https://github.com/anthropics/rattle) is Anthropic's research-preview language. It looks like Rust, and you can attach machine-checked contracts to functions. This folder holds a port of Pudding's core text rules to Rattle's Rust dialect.

## What this is, and what it is not

**It is a reference port.** `text.rs` implements `words`, `collapse`, `capitalize_first`, `ensure_terminal` and `basic` from [`engine.js`](../engine.js), for single-word fillers (um, uh, erm).

**It is not the shipped engine, and it has not been built with Rattle.** Pudding is a Windows desktop app. Rattle, as of its current README:

- compiles to **x86-64 Linux only**, with no Windows or macOS target,
- has to be built from source (the README says four to six hours, 16 to 32 GiB of RAM),
- has no Node.js or Electron binding, so the app could not call it,
- calls itself a research preview that is "not maintained" and "not security audited".

So the running app uses the JavaScript engine ([`engine.js`](../engine.js)), and this port exists to be checked against it.

## What is checked today

```
npm run test:rattle
```

compiles `text.rs` with plain `rustc` and runs its tests. That checks the logic. It does **not** run Rattle's compiler or any of its proofs. A parity test in [`tests/engine.test.js`](../../tests/engine.test.js) feeds the same inputs to `engine.js` and checks the same answers, so obvious drift is caught. It is a handful of samples, not a proof of equivalence. It needs Rust (<https://rustup.rs>). If `rustc` is missing, the script says so and exits with code 2.

## Build it with Rattle (Linux only)

Follow the [Rattle README](https://github.com/anthropics/rattle/blob/main/rattle/README.md) to build `build/rattle` (x86-64 Linux with AVX2, Bazelisk, rustup, gcc). Then, from a Linux checkout of this repo:

```
rattle build --unproved --crate-name pudding_text --output build/pudding_text src/rattle/text.rs
```

This command is **untested**. It is adapted from the `--unproved` example in the Rattle README. The flags may need changes, and you may need a Bazel crate definition instead.

## Not ported yet

- Phrase fillers ("you know", "sort of"), dictionary and snippet replacement, and voice commands. `engine.js` uses regular expressions for these, and Rattle's standard library has none.
- The routing and prompt logic in `engine.js`.
- Contracts (`requires` / `ensures`). The port is in the Rust dialect, which Rattle proves memory-safe without them. Adding contracts such as "`basic` output is empty or ends in `.`, `!` or `?`" is the natural next step, once the port can be built.

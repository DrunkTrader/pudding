# How Pudding works

Pudding does one thing in a loop: it records while you hold a key, turns the recording into text, and pastes the text. The loop runs in Electron's main process. The window only shows the loop and changes settings, so you can close it and keep dictating.

```
 talk key + microphone                                        your app
        │                                                        ▲
        ▼                                                        │ paste
  native/listener.cs ───events──▶ listener.js ──▶ dictation.js ──┘
        (its own process)                           │      │
                                                    │      └─▶ engine.js   what to paste
                                                    ▼
                                                 groq.js   speech to text, AI editing

  main.js connects these, and draws:  ui/pill.html (floating)   ui/index.html (window)
```

## Files

| File in `src/` | Job |
|---|---|
| `main.js` | The windows, the tray icon, and the list of things a page may ask for |
| `dictation.js` | The loop. Its phases are `rec`, `locked`, `busy`, `done`, `error`, and `idle` |
| `engine.js` | Turns a transcript into the text to paste. Pure functions |
| `groq.js` | The only file that uses the network |
| `store.js` | Settings, words, and history in `~/.pudding`, and the encrypted key |
| `listener.js`, `native/listener.cs` | The talk key, the recorder, and the clipboard. `npm run native` compiles it with the C# compiler that comes with Windows. The comment at the top of `listener.js` describes how the two talk |
| `keys.js` | Turns browser key codes into Windows key codes and readable names |
| `preload.js` | Connects the pages to `main.js`. Pages have no Node access and no network access |
| `ui/` | The window and the pill, which share one stylesheet |

`dictation.js` receives the listener, Groq, the store, and the display as arguments. The tests pass in fakes, so they run the whole loop without a microphone or a network.

## From transcript to text

In `engine.js`, `plan(raw, settings)` decides what to do and `run(raw, settings, io)` does it.

1. If the transcript starts with "Hey Pudding", the rest is an instruction for the AI. The AI applies it to the selected text, or writes new text if nothing is selected. The steps below are skipped.
2. "Press enter", "new line", and "new paragraph" are taken out of the text. A line break at the very end is added back last, so the AI can't drop it.
3. The dictionary is applied, then the snippets.
4. The AI edits the text. Two cases skip the AI. Raw is pasted as it is. A Clean dictation under seven words, with no correction or list in it, is tidied by local rules.
5. The dictionary is applied again to the AI's answer, because a model may change the spelling of a name.

## Rules to keep

- **Keep the user's words.** If the AI fails, the local rules tidy the text instead. If a recording never becomes text, `dictation.js` keeps it in memory so `retry` can send it again. The text is saved to history before it is pasted. If the data file is damaged, it is renamed and kept.
- **Show every error.** Each one reaches the pill as a sentence that says what to do.
- **Give the clipboard back.** `listener.cs` saves every format, pastes, waits one second, and restores them, unless something new was copied. Nothing says when an app has read the clipboard. A shorter wait could paste the old content.
- **Never own the clipboard.** `Clip` uses Win32 calls with no owner window. An owner that doesn't answer window messages freezes the next app that copies.
- **Never take focus.** The text goes wherever the cursor is, so the pill can be clicked but not focused.
- **Stop the listener with the app.** Otherwise its keyboard hook keeps running. It exits when its input closes, which also covers a crash of the app. If the listener itself crashes, `listener.js` restarts it.

## Design

The colours are at the top of `ui/style.css`. The purples come from the logo, and `light-dark()` defines each colour once for both themes. The website in `docs/index.html` repeats the colours it needs, because GitHub Pages can only serve files inside `docs/`.

Each animation shows a state. The shape grows with your voice, ripples while Groq works, bounces when the text is pasted, and shakes on an error. All animation stops when Windows is set to reduce motion.

## Keep it light

- **No graphics card.** `main.js` turns hardware acceleration off, which saves about 40 MB of memory. `scripts/slim.js` then leaves the graphics libraries out of the installer. If you turn acceleration back on, remove that script too.
- **Movement follows the microphone.** `preload.js` sets `--level` and `--turn` about 30 times a second. A CSS transition or an endless animation redraws at the full rate of the screen, which used ten times as much processor time on a 144 Hz screen.
- **Idle means asleep.** The listener waits for the talk key without polling.
- **One block in the installer.** `differentialPackage: false` compresses all files together. Set it back only if Pudding gets automatic updates.

## Common changes

- **Add a style.** Add an entry to `MODES` in `engine.js`. The window lists it automatically.
- **Change a text rule.** Write the test in `tests/engine.test.js` first.
- **Change the logo.** Replace `assets/logo.png`, then run `npm run images`.

## Release a version

1. Set `version` in `package.json` and add the version to `CHANGELOG.md`.
2. Run `npm test`, then `npm run dist`.
3. Install `dist/Pudding-Setup.exe` and dictate a sentence.
4. Commit and push.
5. Run `gh release create v<version> dist/Pudding-Setup.exe`. Keep that file name, because the download links depend on it.

<p align="center"><a href="https://github.com/DrunkTrader/pudding"><img src="docs/hero.png" alt="Pudding" width="340"></a></p>

<p align="center">
  <b>Hold a key. Speak. Release.</b><br>
  Clean text lands at your cursor, in any Windows app.
</p>

<p align="center">
  <a href="https://github.com/DrunkTrader/pudding/releases/latest/download/Pudding-Setup.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://youtu.be/61L6eC8ToW0">Watch the 30-second film</a>
</p>

<p align="center"><img src="docs/app.png" alt="The Pudding window in light and dark mode" width="820"></p>

- [Set up](#set-up)
- [Dictate](#dictate)
- [Choose a style](#choose-a-style)
- [Edit text by voice](#edit-text-by-voice)
- [Teach it your words](#teach-it-your-words)
- [Settings](#settings)
- [Fix a problem](#fix-a-problem)
- [What leaves your PC](#what-leaves-your-pc)
- [Build it yourself](#build-it-yourself)

## Set up

You need Windows 10 or 11, a microphone, and a free [Groq](https://groq.com) account. Groq turns your voice into text.

1. Download and run [`Pudding-Setup.exe`](https://github.com/DrunkTrader/pudding/releases/latest/download/Pudding-Setup.exe).
2. If Windows shows a blue warning, choose **More info**, then **Run anyway**. Windows shows it because the installer isn't signed yet.
3. Create a key at [console.groq.com/keys](https://console.groq.com/keys).
4. Paste the key into Pudding and choose **Connect**.

## Dictate

1. Click where you want the text.
2. Hold <kbd>Left Ctrl</kbd> + <kbd>Left Alt</kbd> and speak.
3. Release the keys. The text appears at your cursor.

For longer dictation, double-tap the keys to keep recording. Tap once to finish.

You can say these as you talk:

| Say | Get |
|---|---|
| "um so send it tomorrow" | So send it tomorrow. |
| "coffee at 2, actually 3" | Coffee at 3. |
| "one eggs, two milk, three bread" | A numbered list |
| "new line" or "new paragraph" | A line break or a blank line |
| "press enter", at the end | The text, then the Enter key |

Pudding borrows your clipboard to paste, then puts back what you had copied, including images and files.

Pudding keeps your last 500 dictations under **Recent**, where you can search, copy, or delete them.

## Choose a style

Pick a style on the **Dictate** screen. It applies to everything you say next.

| Style | What it does |
|---|---|
| Clean | Keeps your words, and removes the ums and false starts |
| Email | Writes a polished email body with paragraphs |
| Chat | Writes a short, casual message |
| Prompt | Writes clear instructions for an AI assistant |
| Raw | Pastes exactly what was heard, with no AI editing |

## Edit text by voice

1. Select some text in any app.
2. Hold the keys and say "Hey Pudding", then what you want. For example: "Hey Pudding, make this shorter."
3. Release the keys. The new text replaces the selection.

If nothing is selected, Pudding writes new text at your cursor.

## Teach it your words

Open **Words** to fill in two lists:

- **Dictionary** fixes names and terms. "n eight n" becomes `n8n`.
- **Snippets** paste a longer text when you say a short phrase. "my address" becomes your full address.

## Settings

| Setting | Default | Notes |
|---|---|---|
| Talk key | Left Ctrl + Left Alt | One key, or up to three held together. Pick keys you never type with |
| Microphone | System default | |
| Language | English | Choose **Detect automatically** if you switch between languages |
| Groq key | | Pudding checks a new key before it saves it |

Closing the window doesn't stop Pudding. To quit, right-click its icon in the tray and choose **Quit**.

## Fix a problem

| Problem | What to do |
|---|---|
| Nothing happens when you hold the keys | Open Pudding from the tray and read the message under the title. If the app you're typing in runs as administrator, Windows blocks Pudding there |
| "Didn't catch that" or "Couldn't record" | Check the microphone in **Settings**, and in Windows under **Privacy & security > Microphone** |
| "Groq didn't accept your key" | Create a new key and paste it in **Settings** |
| "Can't reach Groq" | Check your internet, then choose **Try again** |
| "You've reached Groq's limit" | Wait a few minutes, then choose **Try again**. Free Groq accounts have usage limits |
| "Couldn't paste" | Copy the text from **Recent** |
| The text is in the wrong language | Change **Language** in **Settings** |

When a recording doesn't go through, Pudding keeps it until your next one, or until you quit. **Try again** on the pill pastes the text at your cursor. **Try again** in the window saves it to **Recent** instead.

If that doesn't help, [open an issue](https://github.com/DrunkTrader/pudding/issues).

## What leaves your PC

Pudding has no server of its own. It sends these to Groq, using your key:

- **Your recording**, every time you dictate.
- **The text**, when AI edits it. Raw dictations are never sent back, and neither are most Clean dictations under seven words.
- **Your dictionary's spellings**, so that names come out right.
- **Your instruction and the selected text**, when you say "Hey Pudding", in any style.

Everything else stays on your PC, in `%USERPROFILE%\.pudding`: settings, history, your latest recording, and your Groq key, which Windows encrypts.

Uninstalling Pudding doesn't delete your data. To remove it, delete `%USERPROFILE%\.pudding` and `%APPDATA%\Pudding`.

## Build it yourself

You need Windows and [Node.js](https://nodejs.org) 22 or newer. The C# compiler that Pudding also uses comes with Windows.

```
git clone https://github.com/DrunkTrader/pudding
cd pudding
npm install
npm start
```

| Command | What it does |
|---|---|
| `npm start` | Runs the app. Windows shows Electron's icon in the taskbar in this mode |
| `npm test` | Runs the tests |
| `npm run dist` | Builds `dist/Pudding-Setup.exe` |
| `npm run native` | Rebuilds the key listener. `npm start` and `npm run dist` do this for you |
| `npm run images` | Rebuilds the icons from `assets/logo.png` |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the code works. [CHANGELOG.md](CHANGELOG.md) lists what changed, and [TODO.md](TODO.md) lists what's next.

## License

[MIT](LICENSE). The Inter font has its own license, the [SIL Open Font License](assets/inter-LICENSE.txt).

# LiveStage

![A talk drawn in chalk](shots/board.jpg)

Built by Amogh Sai Krishnan. More: [All my cool projects](https://amogh-code.github.io/).

**Talk, and the board draws it.** Open it: https://amogh-code.github.io/livestage/

LiveStage listens while you present and draws your talk behind you in chalk: headlines, circled numbers, numbered steps, timelines, small diagrams, doodles, and any photo you ask for. It follows English, Hindi and Hinglish, and there is no AI model and no server behind it. The drawing decisions are plain rules that run in the page.

Press **Watch a demo** first. It is a short pitch spoken aloud by your browser and drawn by the same engine that will listen to you.

## What to say

| Say | What happens |
| --- | --- |
| Just talk | Each sentence is cut to the few words worth showing |
| "Farmers lose 30 percent of their tomatoes" | A circled number, with a pie when it is a share |
| "Show me a picture of the Taj Mahal", "चाय की फोटो दिखाओ" | A real photo. If no good one is found, nothing is drawn |
| "Make it full screen", "go back" | The photo fills the screen, then returns |
| "First… then… finally…", "in 2021… in 2023…", "from 10 to 500 customers" | Steps, a timeline, bars drawn to scale. One breath at a time works too |
| "The company has three teams: sales, product and operations" | A structure diagram |
| "We started in six, no, I meant eight villages" | The slip is struck through and corrected |
| "No, not that" | Takes back the last thing drawn |
| "Next founder is Rahul", "clean the board" | Wipes the board for a new scene |
| "Show me the whole story", "show all scenes" | Zooms out |
| "Show the QR code" | A code the audience can scan for the notes |

Press `?` in the app for the full list. Every line there can be clicked to try it.

## Browsers

Listening works in Chrome and Edge, and in Safari with Siri or Dictation turned on. Firefox cannot listen, so there you type instead, and everything else works. Speech recognition only runs on `https://` or `localhost`.

## Where things go

- **Your voice:** the browser turns speech into text. Chrome does that on Google's servers.
- **Your talks and your own photos:** kept in this browser only (IndexedDB). Clearing site data deletes them.
- **Photo searches:** the words you asked for go to Wikipedia, Wikimedia Commons and Openverse.
- **The QR code:** the notes are packed inside the code itself, after the `#` in the link, so they are never sent to a server. It is a snapshot from the moment it was shown.

## Run it locally

```
node tools/serve.mjs        # http://localhost:3009
```

There is no build step and nothing to install. The live site is this repository's `main` branch.

## Tests

```
node tests/fusion-fixtures.mjs   # 30 sample pitches and the actions each must produce
node tests/fusion-grammar.mjs    # 1,800 command phrasings in English, Hindi and Hinglish
node tests/spec-cases.mjs        # commands, corrections and topics
node tests/repair-probe.mjs      # corrections, including sentences that must not strike anything
node tests/breaths.mjs           # steps and dates said one breath at a time
node tools/serve.mjs 3010 & node tests/browser.mjs   # the whole page in headless Chrome
```

## Credits

Doodles from Google's [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) dataset (CC BY 4.0) and [Lucide](https://lucide.dev) icons (ISC), drawn with [Rough.js](https://roughjs.com) (MIT). QR codes by Kazuhiko Arase's generator (MIT). Typefaces: Kalam and Mukta (SIL Open Font License). Starter photos are credited one by one in [photos/index.json](photos/index.json).

## The start page

`index.html` is the start page: what this is, how to use it, then Start. The project itself is `play.html` beside it. The start page is written by [`start/make.mjs`](https://github.com/amogh-code/amogh-code.github.io/tree/main/start) in the home page repo, so change it there. Links with a `?` or `#` skip straight to `play.html`.

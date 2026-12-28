# continuo speech

A speaker at the right end of the row under each finished answer reads it aloud. It works without the rest of the suite except [core](../core).

- **Press the speaker** and it reads from the top, or goes on where you paused. While it reads, a pause button stays in the top right corner of the chat, wherever you scroll.
- **Click a sentence** to read from there. Links, buttons, selecting text and double clicks do what they always did.
- The sentence being said is tinted. Code blocks, diagrams and tables aren't read out: it says what they are, outlines them and waits a moment so you can look.
- The chat follows the reading until you scroll away, and again once you scroll back.
- On a TL;DR answer the speaker first opens the full answer. A click on the TL;DR reads only what shows.
- One answer is read at a time.

**Your settings → Read aloud** has the voice and the speed, kept in this browser, and how to add more voices. The list has a search and is grouped by language, yours first.

## Whose voice

The list shows the voices of two places:

- **The computer Pi Roam runs on.** So far it must be a Mac, here or far away. It makes the voice and the page plays it, also on your phone. All its voices are there, downloaded ones too. "System voice" is the one set in the Mac's settings, and the only way to a Siri voice.
- **This device**, marked so: what your browser offers. On a server without voices, as on Linux, these are the only ones. A voice both have is listed once, as the server's.

If the server's voice fails or its sound gets stuck, the browser's default says the same sentence and reads on. The server is tried again after a minute.

## Speed

A Mac takes about a second to load a voice, then 0.1 to 0.5 seconds for a sentence. So a small process of macOS's own `osascript` (about 60 MB) keeps the voice loaded while you have a page open. It starts with your first reading, and from then on with the page. Pointing at the speaker already prepares the first sentence, and the next two are made while one plays. A clicked sentence waits a quarter second anyway, to tell a click from a double click.

## Privacy

No text goes to anyone but your Pi Roam and your browser, and nothing is paid for. Some browsers also offer online voices, which send the text to the browser maker. They are marked "online" and are used only if you pick one.

## Limits

- Safari and the Pi Roam app list only the voices built into macOS as this device's.
- A browser without speech shows no speaker.
- What to read is found by Pi Roam's own marks on the page, as it has no API for it. If an update changes them, the speaker may say nothing or skip parts; the rest of Pi Roam is untouched.
- Core draws the row under an answer for the whole suite (`AnswerParts` in its `contract.web.ts`), as Pi Roam lets only one plugin replace it.

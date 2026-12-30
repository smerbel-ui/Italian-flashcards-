# Piano Piano

A love story in 30 episodes that starts in English and ends mostly in Italian. It works on a phone, offline after the first visit, with no account and no cost.

- [Try it on your computer](#1-try-it-on-your-computer)
- [Look at it on a phone at home](#2-look-at-it-on-a-phone-at-home)
- [Put it online for free](#3-put-it-online-for-free)
- [Add it to the home screen](#4-add-it-to-her-home-screen)
- [Turn on a good Italian voice](#5-turn-on-a-good-italian-voice)
- [Backups](#6-backups)
- [Change something in the story](#7-change-something-in-the-story)

## 1. Try it on your computer

You need Node.js, a free program. Get the "LTS" version from [nodejs.org](https://nodejs.org) and install it like any other app.

1. Download this project: on the GitHub page, choose the branch `claude/youthful-lamport-7t5opk`, then **Code → Download ZIP**. Unzip it.
2. Open a terminal. On a Mac it's the **Terminal** app. On Windows it's **PowerShell**.
3. Type `cd ` (with a space after it), drag the unzipped folder into the window, and press Enter.
4. Type this and press Enter:

   ```bash
   node piano-piano/tools/serve.mjs
   ```

5. It prints an address, `http://localhost:8000`. Open it in your browser.

To stop it, press Ctrl + C in the terminal.

## 2. Look at it on a phone at home

While step 1 is running, it also prints an address "on the same Wi-Fi". Type that into the phone's browser. The phone and the computer must be on the same Wi-Fi. If it doesn't open, your computer's firewall is probably blocking it.

This is only for a look. Offline use and the home-screen app need the online version below, and progress made here does not move there by itself.

## 3. Put it online for free

GitHub Pages hosts it at no cost. You do this once.

1. On the GitHub page for this repository, open **Settings**, then **Pages** in the left menu.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Choose the branch `claude/youthful-lamport-7t5opk` and the folder `/ (root)`, then press **Save**.
4. Wait two or three minutes. The app is then at:

   **https://smerbel-ui.github.io/Italian-flashcards-/piano-piano/**

Anyone with the address can open it. Her progress is never sent anywhere; it stays on her phone. The older flashcard site stays at the address without `piano-piano/` at the end, and the two don't affect each other.

If you later merge this branch, go back to **Settings → Pages** and choose the branch you merged into.

## 4. Add it to her home screen

Do this **before** she starts episode 1. On an iPhone, the home-screen app and the Safari page keep separate progress.

**iPhone:** open the address in **Safari**. Tap the Share button (on newer iPhones it's behind the **…** button), then **Add to Home Screen**, then **Add**.

**Android:** open the address in **Chrome**. Tap **⋮**, then **Add to Home screen** or **Install app**.

Open it once from the new icon while online. After that it works without a connection.

## 5. Turn on a good Italian voice

The phone itself reads the sentences aloud. Test it in the app under **Settings → Try the voice**.

- **iPhone:** in the phone's Settings app, search for "Voices", choose Italian and download one. Turn silent mode off.
- **Android:** in the phone's settings, search for "Text-to-speech" and install the Italian voice data.

If a phone has no Italian voice, the app says so and everything else still works.

## 6. Backups

Progress is saved only on her phone, so clearing browser data or changing phones loses it. In the app, **Settings → Save a backup** makes a small file. **Restore from a backup** reads it back, on any phone. Once a month is plenty.

## 7. Change something in the story

The text is in `source/`, one file per episode, and `source/lexicon.txt` holds the meanings. The format is explained at the top of `tools/build.mjs`. After a change, run:

```bash
node piano-piano/tools/build.mjs
```

```bash
node piano-piano/tools/validate.mjs
```

The first makes the files the app reads. The second checks the teaching rules: meanings, number of new words, repeats, share of Italian, and words used too early.

[ITALIAN-TO-CHECK.md](ITALIAN-TO-CHECK.md) lists the lines a native speaker should look at. The plan behind the story is in [docs/curriculum.md](../docs/curriculum.md).

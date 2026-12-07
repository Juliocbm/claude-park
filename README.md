<p align="center">
  <img src="assets/logo.svg" width="112" height="112" alt="Park logo: a chat bubble with the P of a parking sign">
</p>

<h1 align="center">Park</h1>

<p align="center">
  <strong>Park your ideas. Claude keeps working.</strong><br>
  A parking lot for the prompts you think of while Claude Code is busy:<br>
  no interruptions, no extra quota, nothing forgotten.
</p>

<p align="center">
  <a href="https://github.com/Juliocbm/claude-park/actions/workflows/ci.yml"><img src="https://github.com/Juliocbm/claude-park/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Juliocbm/claude-park/releases/latest"><img src="https://img.shields.io/github/v/release/Juliocbm/claude-park?color=C2410C" alt="Latest release"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=juliocbm.park"><img src="https://vsmarketplacebadges.dev/version-short/juliocbm.park.svg" alt="VS Code Marketplace version"></a>
  <a href="https://open-vsx.org/extension/juliocbm/park"><img src="https://img.shields.io/open-vsx/v/juliocbm/park?label=Open%20VSX&color=A60EE5" alt="Open VSX version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Juliocbm/claude-park?color=blue" alt="License: MIT"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Claude%20Code-%E2%89%A5%202.1.332-D97757" alt="Claude Code 2.1.332 or newer"></a>
  <a href="#install"><img src="https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.74-007ACC" alt="VS Code 1.74 or newer"></a>
</p>

<p align="center">
  <a href="https://juliocbm.github.io/claude-park/">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#commands">Commands</a> ·
  <a href="https://github.com/sponsors/Juliocbm">Sponsor</a> ·
  <a href="https://ko-fi.com/juliocbm">Ko-fi</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src="assets/demo-en.png" width="452" alt="The Park window in VS Code: four parked ideas, the first one waiting for Claude to finish">
</p>

## The problem

You gave Claude a long task. While it works, ideas keep coming: *"later, ask it why the login fails"*, *"then we
need to check the logs"*, *"oh, and it should update the README"*. And every option is bad:

- **Type it in the chat,** and Claude reads it mid-task and drifts away from what it was doing.
- **Open another conversation,** and two Claudes burn your quota at the same time.
- **Keep it in your head,** and half an hour later it's gone.

**Park is the fourth option.** You set the idea aside in a second, Claude never notices, and when *you* decide, you
send it to whichever conversation you want.

## Why Park

- 🎯 **It never derails Claude.** Nothing you park reaches it until it finishes what it's doing.
- 🪙 **It spends no quota.** Parking, viewing, reordering and deleting don't use the AI. Only what you send to the
  chat counts, like any message.
- 💾 **Nothing gets forgotten.** Your pile survives closing VS Code or restarting your computer, and it works across
  all your Claude accounts.
- 🧹 **A clearer head.** Instead of twenty loose ideas you have one list. You decide what goes first and what gets
  dropped.
- ⏳ **It waits its turn.** If the conversation is busy, Park waits for Claude to finish, then types your idea into
  the chat box.
- 🧭 **It goes where you want.** The conversation where the idea came up, another one you have open, a brand-new one,
  or a closed one that Park reopens.
- ✋ **You're in charge.** Nothing runs on its own: you choose what, when and where.

## How it works

**1. Park it.** While Claude works, type:

```
/park ask it why the login fails
```

It's saved instantly. Claude doesn't see it, doesn't get interrupted, and none of your quota is spent. In VS Code you
can also park an idea from almost anywhere with **Ctrl+Alt+P** (Cmd+Alt+P on macOS), without going to the chat.

**2. Shape your pile.** The Park icon in VS Code's sidebar opens a small window with everything you parked in that
project. Reorder by dragging, edit, delete. They're drafts: they don't have to be perfect.

**3. Run it when you're ready.** Hit ▶ and choose where it goes:

- **the conversation where the idea came up;**
- **another one you have open;**
- **a brand-new conversation** (in VS Code or in a terminal);
- **a closed one**, which Park resumes.

If that conversation is busy, Park **waits for Claude to finish**. When it's done, the text appears typed in the chat
box and you just press Enter. The window shows the delivery status at the bottom, and **Sent** keeps what you already
delivered. If you don't want to wait for background work Claude left running, **Run now** stops waiting for it.

## Install

### 1. The plugin

The plugin gives you the `/park` commands and delivers your ideas to a conversation. In Claude Code in a terminal:

```
/plugin marketplace add Juliocbm/claude-park
/plugin install park@claude-park
```

In VS Code the Claude chat has no `/plugin`, so run this in a terminal instead:

```
claude plugin marketplace add Juliocbm/claude-park
claude plugin install park@claude-park
```

### 2. The VS Code window (optional)

Search for **Park** in VS Code's Extensions view, or get it from the
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=juliocbm.park). Editors that use Open VSX
have it on [Open VSX](https://open-vsx.org/extension/juliocbm/park). Each
[release](https://github.com/Juliocbm/claude-park/releases/latest) also has its `.vsix`. Without the window, Park works
with the commands.

The window and the plugin share the same pile (`~/.park`), so what you park with `/park` shows up in the window and
vice versa. Delivering to a conversation that is already open needs the plugin (that session delivers the text when
Claude is free), and so does a conversation the window opens in a terminal, new or reopened: the terminal starts
without the text, and the plugin in that session puts it in the box, or sends it if your delivery option is `send`.
Without the plugin there, the idea stays in the pile. A new VS Code conversation works without the plugin and leaves
the text in the box for you to press Enter.

**Requirements:** Claude Code 2.1.332 or newer, in VS Code or in the terminal; VS Code 1.74 or newer for the window.

## Options

| Option | What you decide |
| --- | --- |
| **Delivery** | **Leave it in the box** (the default): the text appears in the chat and you press Enter. **Send it**: it goes out as soon as Claude is free, even if you're not watching. |
| **Language** | English, Spanish, or automatic, which follows Claude Code's `language` setting, or your system's language when that isn't set. Commands are always in English. |
| **Run now** | By default Park also waits for work Claude left running in the background. **Run now** stops waiting for that, but it never cuts Claude off mid-answer. |

Delivery and Language are set in Claude Code's `/config` (plugin "park"). **Run now** is a command: `/park now N`.

## Commands

Park also works without VS Code. These commands work in the terminal and in VS Code's Claude chat:

```
/park <text>        park an idea
/park -- <text>     park it literally (even if it starts with a command word)
/park list          see your pile
/park run [2]       run item 2 (asks where to send it)
/park now 2         stop waiting for background work on item 2
/park cancel 2      cancel a delivery that is waiting
/park edit 2 ...    rewrite it
/park rm 2          delete it
/park up 3          move it up the list
/park mv 3 1        move item 3 to position 1
```

When you run an item, you choose where it goes: this conversation, the related one, another one you have open, or a
new one. From the terminal, a new conversation gets the text copied to your clipboard so you can paste it there
(the VS Code window opens conversations directly).

## Good to know

<details>
<summary><strong>Limits and requirements</strong></summary>

- **"Leave it in the box" needs you to press Enter.** That's on purpose. If Claude ended its turn by asking you
  something, you don't want your parked idea to jump ahead of your answer. If you'd rather have it go out on its
  own, switch **Delivery** to *Send it*, knowing that risk.
- **If you're typing in the box, Park doesn't touch it.** It waits until the box is empty and lets you know.
- **One at a time.** If you send three ideas to the same conversation, they go out one after another, each time
  Claude finishes.
- **A new conversation opened from VS Code always leaves the text in the box,** even with *Send it*.
- **Each project has its own pile.** What you park in one project doesn't show up in another.
- **In a VS Code terminal, the shortcut goes to the terminal.** While a terminal has focus, Ctrl+Alt+P doesn't reach
  Park. To make it work there too, add `park.add` to the `terminal.integrated.commandsToSkipShell` setting.
- **The window needs a trusted folder.** In Restricted Mode VS Code turns Park's window off (and Claude Code too).
  Click *Restricted Mode* in the status bar and choose *Trust*.
- **Opening a conversation from the window has requirements.** A new VS Code conversation needs the Claude Code
  extension. A new or reopened conversation in a terminal needs Claude Code's native installer (on Windows,
  `claude.exe`; the npm `claude.cmd` alone isn't enough) and the park plugin 0.1.1 or newer in the Claude account it
  runs under. To reopen conversations from several accounts, install the plugin in each one.
- **On macOS and Linux, open the project by its real path.** If you open it through a symbolic link, the window and
  your conversations can end up with different piles.
- **It doesn't think for you.** Park doesn't summarize, prioritize or interpret your notes. It's a parking lot, not
  an assistant.
- **It lives on your computer.** It doesn't sync across machines or share with other people.
- **In the terminal, only commands for now.** A terminal window may come later.
- **Claude Code only.** Waiting for Claude to finish and typing into its chat box rely on features only Claude
  Code has, so Park doesn't work with other AI assistants.

</details>

## Development

```
git clone https://github.com/Juliocbm/claude-park
cd claude-park
npm run test:node        # core tests
npm run test:mod         # plugin tests (needs Claude Code)
npm run validate         # marketplace and plugin manifests
cd extension && npm ci && npm test && npm run package
```

To try the plugin from your clone, start Claude Code with `claude --plugin-dir ./plugins/park`.

## Support Park

Park is free. If it saves you time, you can support it on [GitHub Sponsors](https://github.com/sponsors/Juliocbm) or [Ko-fi](https://ko-fi.com/juliocbm).

## License

[MIT](LICENSE). Park is an independent project, not affiliated with or endorsed by Anthropic. Claude and Claude Code
are trademarks of Anthropic.

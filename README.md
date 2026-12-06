**English** · [Español](README.es.md)

# Park — park your ideas, Claude keeps working

## Ever had this happen?

You gave Claude a long task. While it works, something pops into your head: *"later, ask it why the login fails"*,
*"then we need to check the logs"*, *"oh, and it should update the README"*.

And you don't know what to do with it:

- **If you type it in the chat,** Claude reads it mid-task and drifts away from what it was doing.
- **If you open another conversation,** you have two Claudes burning your quota at the same time.
- **If you keep it in your head,** half an hour later it's gone.

**Park solves exactly that.**

## What it is

Park is a parking lot for your ideas. You set them aside in a second, Claude never notices, and when *you* decide,
you send them to whichever conversation you want.

## How to use it: three steps

**1. Park it.** While Claude works, type:

```
/park ask it why the login fails
```

It's saved instantly. Claude doesn't see it, doesn't get interrupted, and none of your quota is spent. If you use
VS Code, you can also park ideas with a keyboard shortcut, without going to the chat.

**2. Your ideas pile up.** In VS Code you get a small window with everything you parked in that project:

```
PARK · my-project                            [+]
 1  ask it why the login fails             ▶ ✎ ✕
 2  check the server logs                  ▶ ✎ ✕
 3  update the README                      ▶ ✎ ✕
```

Open it from the Park icon in the sidebar. Add an idea from almost anywhere with **Ctrl+Alt+P** (Cmd+Alt+P on macOS;
in a terminal, see the limits), reorder by dragging, and edit or delete them. They're drafts: they don't have to
be perfect.

**3. Run them whenever you want.** Hit ▶ and Park asks where to send it:

- **the conversation where the idea came up;**
- **another one you have open;**
- **a brand-new conversation** (in VS Code or in a terminal);
- **a closed one**, which Park resumes.

If that conversation is busy, Park **waits for Claude to finish**. When it's done, the text appears typed in the
chat box and you just press Enter. The window shows the delivery status at the bottom, and **Sent** keeps what you
already delivered. If you don't want to wait for background work Claude left running, **Run now** stops waiting for it.

## Why you'll find it useful

- **You never derail Claude.** Nothing you park reaches it until it finishes what it's doing.
- **No quota spent.** Parking, viewing, reordering and deleting don't use the AI. Only what you send to the chat
  counts, like any message.
- **Nothing gets forgotten.** Your pile survives closing VS Code or restarting your computer, and it works across
  all your Claude accounts.
- **A clearer head.** Instead of twenty loose ideas you have one list. You decide what goes first and what gets
  dropped.
- **You're in charge.** Nothing runs on its own: you choose what, when and where.

## Your options

| Option | What you decide |
| --- | --- |
| **Delivery** | **Leave it in the box** (the default): the text appears in the chat and you press Enter. **Send it**: it goes out as soon as Claude is free, even if you're not watching. |
| **Language** | English, Spanish, or automatic, which follows Claude Code's `language` setting, or your system's language when that isn't set. Commands are always in English. |
| **Run now** | By default Park also waits for work Claude left running in the background. **Run now** stops waiting for that, but it never cuts Claude off mid-answer. |

Delivery and Language are set in Claude Code's `/config` (plugin "park"). **Run now** is a command: `/park now N`.

## If you don't use VS Code

Park also works in the terminal, with commands (they work the same in VS Code's Claude chat):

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

## What you should know (its limits)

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

## In one sentence

**Park lets you think out loud without interrupting Claude or spending quota, and turns those loose ideas into a
list you decide when and where to run.**

## Install

**The plugin** (the `/park` commands). These work once the first version is published:

```
/plugin marketplace add Juliocbm/claude-park
/plugin install park@claude-park
```

To try it now from a local clone:

```
claude --plugin-dir <clone>/plugins/park
```

**The VS Code window** is a separate extension (`.vsix`). Download `park-<version>.vsix` from this repository's
[Releases](https://github.com/Juliocbm/claude-park/releases) page (releases appear once published; the first one
comes after the live test), then run **Extensions: Install from VSIX…** from VS Code's command palette. It's optional:
without it, Park works with the terminal commands. The window and the plugin share the same pile (`~/.park`), so what you park with `/park` shows up in the window and vice versa. Delivering to a conversation that is already open needs the plugin (that session delivers the text when Claude is free), and so does a conversation the window opens in a terminal, new or reopened: the terminal starts without the text, and the plugin in that session puts it in the box, or sends it if your delivery option is `send`. Without the plugin there, the idea stays in the pile. A new VS Code conversation works without the plugin and leaves the text in the box for you to press Enter.

**Requirements:** Claude Code 2.1.332 or newer for the plugin (the version Park was tested with), in VS Code or in the
terminal; VS Code 1.74 or newer for the window.

## License

[MIT](LICENSE)

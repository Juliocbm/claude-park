# Park

**Park your ideas. Claude keeps working.**

A parking lot for the prompts you think of while Claude Code is busy. Set them aside in a second, without
interrupting Claude or spending quota, and send them when *you* decide.

<img src="https://raw.githubusercontent.com/Juliocbm/claude-park/main/assets/demo-en.png" width="452" alt="The Park window in VS Code: four parked ideas, the first one waiting for Claude to finish">

## Why Park

You gave Claude a long task, and while it works the ideas keep coming. Typing them in the chat derails Claude,
opening another conversation burns your quota twice, and keeping them in your head means losing them. Park is the
fourth option:

- 🎯 **It never derails Claude.** Nothing you park reaches it until it finishes what it's doing.
- 🪙 **It spends no quota.** Parking, viewing, reordering and deleting don't use the AI. Only what you send counts,
  like any message.
- 💾 **Nothing gets forgotten.** Your pile survives closing VS Code or restarting your computer, and it works across
  all your Claude accounts.
- ⏳ **It waits its turn.** If the conversation is busy, Park waits for Claude to finish, then types your idea into
  the chat box.
- 🧭 **It goes where you want.** The conversation where the idea came up, another one you have open, a brand-new one,
  or a closed one that Park reopens.
- ✋ **You're in charge.** Nothing runs on its own. By default the text waits in the chat box until you press Enter.

## How it works

1. **Park it.** Press **Ctrl+Alt+P** (**Cmd+Alt+P** on macOS) from almost anywhere, or type `/park <text>` in the
   Claude chat. It's saved instantly: Claude doesn't see it.
2. **Shape your pile.** The **Park** icon in the Activity Bar shows everything you parked in the project. Reorder by
   dragging, edit, delete.
3. **Run it when you're ready.** Press **▶** and choose where it goes: a Claude conversation you have open, a new one
   in VS Code or in a terminal, or a closed one. If that conversation is busy, Park waits for Claude to finish; then
   the text appears in the chat box and you press Enter.

## Get started

1. Install this extension.
2. Install the **park** plugin in Claude Code. The VS Code chat has no `/plugin`, so run this in a terminal:

   ```
   claude plugin marketplace add Juliocbm/claude-park
   claude plugin install park@claude-park
   ```

The plugin gives you the `/park` commands and delivers your ideas to conversations that are already open, or that the
window opens in a terminal. A new VS Code conversation works without it and leaves the text in the box for you to press
Enter. The window and the plugin share the same pile (`~/.park`).

**Requirements:** VS Code 1.74 or newer, and Claude Code 2.1.332 or newer.

## Settings

- `park.language`: the language of the window. `auto` (the default) follows VS Code; or `en`, `es`.
- How ideas are delivered (left in the box, or sent as soon as Claude is free) is set in Claude Code's `/config`,
  plugin "park".

## Good to know

- **The window needs a trusted folder.** In Restricted Mode VS Code turns it off (and Claude Code too). Click
  *Restricted Mode* in the status bar and choose *Trust*.
- **In a VS Code terminal, the shortcut goes to the terminal.** To make it work there too, add `park.add` to the
  `terminal.integrated.commandsToSkipShell` setting.
- **A new VS Code conversation needs the Claude Code extension;** without it that option is not offered.
- **Terminal conversations (new or reopened) need Claude Code's native installer:** on Windows, `claude.exe` (the npm
  `claude.cmd` alone is not enough). They also need the park plugin 0.1.1 or newer in the Claude account the
  conversation runs under; to reopen conversations from several accounts, install it in each one.
- **On macOS and Linux, open the folder by its real path.** Through a symbolic link, the window and your conversations
  can end up with different piles.
- **Run now** stops waiting for background work Claude left running; **Sent** keeps what you already delivered.

## Learn more

[Website](https://juliocbm.github.io/claude-park/) ·
[Full documentation](https://github.com/Juliocbm/claude-park#readme) ·
[Español](https://github.com/Juliocbm/claude-park/blob/main/README.es.md) ·
[Report an issue](https://github.com/Juliocbm/claude-park/issues) ·
[Sponsor](https://github.com/sponsors/Juliocbm)

[MIT](https://github.com/Juliocbm/claude-park/blob/main/LICENSE). Park is an independent project, not affiliated with
or endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic.

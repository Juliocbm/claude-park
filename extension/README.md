# Park for VS Code

The window of [Park](https://github.com/Juliocbm/claude-park): a parking lot for your ideas while Claude Code keeps working.

- A **Park** icon in the Activity Bar shows the pile of ideas you parked in the current project.
- Add one from almost anywhere with **Ctrl+Alt+P** (Cmd+Alt+P on macOS); edit, delete, or reorder by dragging. While a
  terminal has focus the shortcut goes to the terminal, unless you add `park.add` to the
  `terminal.integrated.commandsToSkipShell` setting.
- Press **▶** to send an idea to a Claude session you have open, to a new VS Code session, to a new terminal session, or to a closed session (resumed).
- **Run now** stops waiting for background work; **Sent** keeps what you already delivered; the delivery status shows at the bottom.
- The language follows VS Code, or set `park.language` (`auto`, `en`, `es`).

## Install

Download `park-<version>.vsix` from the [Releases](https://github.com/Juliocbm/claude-park/releases) page, then run **Extensions: Install from VSIX…** from the command palette.

## Requirements

VS Code 1.74 or newer. Delivering to a Claude session that is already open needs the **park** plugin installed in Claude Code (the VS Code chat has no `/plugin`, so in a terminal run `claude plugin marketplace add Juliocbm/claude-park`, then `claude plugin install park@claude-park`), and so does a session the window opens in a terminal, new or reopened: the terminal starts without the text and the plugin in that session puts it in the box (or sends it, with the `send` delivery option). A new VS Code session works without the plugin and leaves the text in the box for you to press Enter. The window and the plugin share the same pile (`~/.park`).

Limits:

- The window needs a trusted folder: in Restricted Mode VS Code turns it off (and Claude Code too). Click *Restricted
  Mode* in the status bar and choose *Trust*.
- A new VS Code session needs the Claude Code extension; without it that option is not offered.
- The terminal options (a new session, or reopening a closed one) need Claude Code's native installer: on Windows,
  `claude.exe` (the npm `claude.cmd` alone is not enough). They also need the park plugin 0.1.1 or newer in the Claude
  account the session runs under; to reopen sessions from several accounts, install it in each one.
- On macOS and Linux, open the folder by its real path: through a symbolic link, the window and your sessions can use
  different piles.

Full documentation: [README](https://github.com/Juliocbm/claude-park#readme) · [Español](https://github.com/Juliocbm/claude-park/blob/main/README.es.md)

[MIT](LICENSE)

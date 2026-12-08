# Park

**Park your ideas. Claude keeps working.** A parking lot for the prompts you think of while Claude Code is busy:
no interruptions, no extra quota, nothing forgotten.

While Claude works on a long task, type `/park <your idea>`. The idea is saved instantly: Claude doesn't see it, isn't
interrupted, and no quota is spent. When you're ready, run it and choose where it goes: this conversation, another one
you have open, or a new one. If that conversation is busy, Park waits for Claude to finish, then types the idea into
the chat box for you to press Enter (or sends it, if you choose that option).

Park works in Claude Code only (in the terminal and in VS Code), version 2.1.332 or newer. It is a Claude Code mod:
chat and Cowork don't load it.

## Install

In Claude Code in a terminal:

```
/plugin install park --marketplace Juliocbm/claude-park
```

In VS Code the Claude chat has no `/plugin`, so run this in a terminal instead:

```
claude plugin marketplace add Juliocbm/claude-park
claude plugin install park@claude-park
```

## Commands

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

## Options

Set them in Claude Code's `/config`, under the plugin "park":

- **Delivery:** `box` (the default) writes the idea in the chat box and you press Enter; `send` sends it as soon as
  Claude is free.
- **Language:** `auto` (Claude Code's `language` setting, else your system's), `en` or `es`. Commands stay in English.

An optional VS Code window shares the same pile: search for **Park** in VS Code's Extensions view.

## What Park reads, writes and sends

- **Writes** only to `~/.park/` on your computer: your parked ideas and a small record of each open conversation, in
  plain JSONL files, one pile per project.
- **Reads** `~/.park/`, the current conversation (its first message and the end of its transcript, to name it in the
  list of conversations), Claude Code's `language` setting, and the environment variables `HOME` or `USERPROFILE`,
  `CLAUDE_CONFIG_DIR` (to tell your Claude accounts apart) and `PARK_HANDOFF` (set by the VS Code window when it opens
  a terminal).
- **Sends** nothing over the network. Nothing leaves your computer. An idea reaches Claude only when you run it: Park
  writes it in the chat box or sends it as your message, exactly as if you had typed it. If the idea is a slash
  command, running it runs that command. When you send an idea to a new conversation from the terminal, Park copies
  it to your clipboard.
- **Runs** no external programs and installs no packages. Everything goes through Claude Code's mod API.

## More

Full guide, the VS Code window and the website: https://github.com/Juliocbm/claude-park

## License

MIT. Park is an independent project, not affiliated with or endorsed by Anthropic. Claude and Claude Code are
trademarks of Anthropic.

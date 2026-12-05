# opencode-vim-panes

Vim keys in the OpenCode prompt, and simple keys to show or hide the sidebars and terminal.

Two plugins for the [OpenCode](https://opencode.ai) V2 terminal UI:

- **vi-mode**: Normal and Visual mode in the prompt box, with the system clipboard.
- **sidebars**: one key for the left sidebar, and a terminal key that both opens *and* closes the terminal.

Tested on OpenCode 2.4.2, macOS.

## Install

```sh
git clone https://github.com/ankittripathi1/opencode-vim-panes.git
cd opencode-vim-panes
ln -s "$PWD/vi-mode"  ~/.config/opencode/plugins/vi-mode
ln -s "$PWD/sidebars" ~/.config/opencode/plugins/sidebars
```

OpenCode loads every folder in `~/.config/opencode/plugins/`. The links mean a `git pull` updates the plugins. If they don't show up, run `/reload` in OpenCode.

To remove them, delete the two links.

## vi-mode

Press `Esc` in the prompt. The cursor turns into a block and `NORMAL` shows in the footer.

### Normal mode

| Keys | What they do |
|---|---|
| `h` `j` `k` `l` | Move left, down, up, right |
| `w` `b` | Next word, previous word |
| `0` `^` `$` | Line start, first letter, line end |
| `gg` `G` | First line, last line |
| `i` `a` `I` `A` | Type before, after, at line start, at line end |
| `o` `O` | New line below, above |
| `x` `X` | Delete letter under, before the cursor |
| `dd` `D` `dw` `db` | Delete line, to line end, word forward, word back |
| `cc` `C` `cw` `s` `S` | Delete, then start typing |
| `yy` | Copy line |
| `p` `P` | Paste after, before |
| `u` `Ctrl+R` | Undo, redo |
| `v` `V` | Select letters, select lines |
| `Enter` | Send the prompt and go back to typing |

### Visual mode

Press `v` (letters) or `V` (whole lines), move with the Normal mode keys, then:

| Keys | What they do |
|---|---|
| `d` `x` | Delete the selection |
| `y` | Copy the selection |
| `c` | Delete the selection, then start typing |
| `p` | Replace the selection with the clipboard |
| `Esc` | Cancel |

### Good to know

- **Clipboard.** Copy and delete use the system clipboard, like vim's `clipboard=unnamedplus`. You can paste into other apps, and paste text from them with `p`. Copied lines paste back as lines.
- **Esc still stops the agent.** `Esc` in Normal mode works as before, so pressing `Esc` twice still stops a running session.
- **Not supported yet:** counts (`3j`), text objects (`ciw`), `e`, `f`, `t`, and `.` repeat.

## sidebars

| Key | What it does |
|---|---|
| `Ctrl+L` | Show or hide the left sidebar (session tabs) |
| your `terminal.toggle` key | Now also closes the terminal while it has focus |

**Left sidebar.** OpenCode has no command for this, so the plugin switches `tabs.mode` in `cli.json` between `off` and its last value. OpenCode reloads `cli.json` on its own.

**Terminal.** When the terminal pane has focus, it sends every key to the shell. So the toggle key could open the terminal but not close it. The plugin catches that key first, so the same key now closes the terminal too.

## Suggested keys

Add this to `~/.config/opencode/cli.json`:

```json
{
  "keybinds": {
    "session.sidebar.toggle": "ctrl+b",
    "input.move.left": "left",
    "session.background": "<leader>b",
    "terminal.toggle": "ctrl+`,ctrl+y",
    "sidebars.tabs.toggle": "ctrl+l"
  }
}
```

| Key | What it does |
|---|---|
| `Ctrl+B` | Right sidebar |
| `Ctrl+L` | Left sidebar |
| ``Ctrl+` `` or `Ctrl+Y` | Terminal. Some terminal apps can't send ``Ctrl+` ``, so `Ctrl+Y` is a backup. |

`Ctrl+B` moves the cursor left by default, so the config takes it away from `input.move.left` first. If you use tmux, `Ctrl+B` is the tmux prefix, so pick another key.

## How it works, and the risk

vi-mode edits the prompt through an internal OpenTUI object (`renderer.currentFocusedEditor`). The terminal fix listens to raw key presses (`renderer.keyInput`). Neither is part of the official plugin API, so an OpenCode update can break them. If that happens, remove the links and OpenCode works as before. Issues and pull requests are welcome.

## License

[MIT](LICENSE)

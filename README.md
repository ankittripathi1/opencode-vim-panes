# opencode-tui-plugins

Small TUI plugins for OpenCode V2 (tested on 2.4.2).

- **vi-mode**: vi normal and visual mode in the prompt.
- **sidebars**: a key to show or hide the left sidebar (session tabs).

## Install

OpenCode loads any plugin folder in `~/.config/opencode/plugins/`. Link the folders there, so edits in this repo apply right away:

```sh
git clone https://github.com/ankittripathi1/opencode-tui-plugins.git
ln -s "$PWD/opencode-tui-plugins/vi-mode" ~/.config/opencode/plugins/vi-mode
ln -s "$PWD/opencode-tui-plugins/sidebars" ~/.config/opencode/plugins/sidebars
```

Run `/reload` in OpenCode if they don't show up.

## vi-mode

Press `Esc` in the prompt to enter NORMAL. The cursor turns into a block and the mode shows in the footer.

| Mode | Keys |
|---|---|
| NORMAL, move | `h j k l` `w b` `0 ^ $` `gg G` |
| NORMAL, back to typing | `i a I A o O s S C cc cw` |
| NORMAL, edit | `x X dd D dw db yy p P u ctrl+r` |
| NORMAL, select | `v` characters, `V` lines |
| VISUAL | same moves, then `d`/`x` delete, `y` copy, `c` change, `p` replace, `Esc` cancel |

- `Enter` in NORMAL sends the prompt and goes back to typing.
- `Esc` in NORMAL works like before, so a double `Esc` still stops a running session.
- Copy and delete put text on the system clipboard, and `p`/`P` paste from it (`pbcopy`/`pbpaste` on Mac, PowerShell on Windows, `wl-copy` or `xclip` on Linux). Copied lines end with a newline, so they paste back as lines.
- Not supported yet: counts (`3j`), text objects (`ciw`), `e`, `f`/`t`.

The plugin edits the prompt through an internal OpenTUI object (`renderer.currentFocusedEditor`), not the official plugin API. An OpenCode update can break it. If that happens, remove the link and OpenCode works as before.

## sidebars

OpenCode has no command to hide the left sidebar, so this plugin flips `tabs.mode` in `cli.json` between `off` and its last value. The TUI reloads `cli.json` on save.

Command id `sidebars.tabs.toggle`, default `ctrl+l`.

It also fixes the terminal toggle. While the terminal pane has focus it sends every key to the shell, so the `terminal.toggle` key could open the pane but not close it. The plugin catches the `terminal.toggle` keys first, so the same key closes it.

## Keybinds I use

In `~/.config/opencode/cli.json`:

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

`ctrl+b` moves the cursor left by default, so it is removed from `input.move.left` first. tmux users: `ctrl+b` is the tmux prefix, so pick another key.

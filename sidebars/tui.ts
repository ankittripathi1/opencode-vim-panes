/**
 * sidebars: pane toggles OpenCode does not do on its own.
 *
 * 1. Left sidebar (the vertical session tabs). OpenCode has no command for it, so the plugin flips
 *    `tabs.mode` in cli.json between "off" and its last value. The TUI reloads cli.json on save.
 *    Command id `sidebars.tabs.toggle` (default ctrl+l). Rebind it in cli.json under `keybinds`.
 *
 * 2. Terminal pane. While the terminal has focus it sends every key to the shell, so the
 *    `terminal.toggle` key can open the pane but not close it. The plugin catches the
 *    `terminal.toggle` keys before the terminal does and runs the command.
 *
 * The right sidebar uses the built-in `session.sidebar.toggle`.
 */
import { Plugin } from "@opencode/plugin/tui"
import { readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const CLI_JSON = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode", "cli.json")

type KeyEvent = {
  name: string
  ctrl: boolean
  shift: boolean
  meta: boolean
  super?: boolean
  preventDefault(): void
  stopPropagation(): void
}

// True when a single-key shortcut such as "ctrl+`" matches the event. Sequences never match.
const matches = (shortcut: string, event: KeyEvent) => {
  if (/\s|<|>/.test(shortcut)) return false
  const parts = shortcut.toLowerCase().split("+")
  const name = parts.pop()
  const mods = new Set(parts)
  return (
    name === event.name.toLowerCase() &&
    mods.has("ctrl") === event.ctrl &&
    mods.has("shift") === event.shift &&
    (mods.has("alt") || mods.has("meta")) === event.meta &&
    mods.has("super") === (event.super ?? false)
  )
}

export default Plugin.define({
  id: "sidebars",
  setup(ctx) {
    const renderer = ctx.renderer as any

    // Last non-off mode, so turning tabs back on restores it.
    let lastMode = "on"

    const toggleTabs = () => {
      try {
        const config = JSON.parse(readFileSync(CLI_JSON, "utf8"))
        const current = config.tabs?.mode ?? "auto"
        if (current !== "off") lastMode = current
        config.tabs = { ...config.tabs, mode: current === "off" ? lastMode : "off" }
        writeFileSync(CLI_JSON, JSON.stringify(config, null, 2) + "\n")
      } catch (error) {
        ctx.ui.toast.show({ variant: "error", message: `Could not update cli.json: ${error}` })
      }
    }

    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "sidebars.tabs.toggle",
          title: "Toggle left sidebar (tabs)",
          group: "Session",
          bind: "ctrl+l",
          palette: true,
          run: toggleTabs,
        },
      ],
    }))

    // The embedded terminal is the only focusable thing that takes raw keys and has write().
    const terminalFocused = () => {
      const focused = renderer.currentFocusedRenderable
      return !!focused && !renderer.currentFocusedEditor && typeof focused.write === "function"
    }

    // Runs before the keymap and the terminal's own key handler.
    const onKey = (event: KeyEvent) => {
      if (!terminalFocused()) return
      if (!ctx.keymap.shortcuts("terminal.toggle").some((s) => matches(s, event))) return
      event.preventDefault()
      event.stopPropagation()
      ctx.keymap.dispatch("terminal.toggle")
    }
    renderer.keyInput.prependListener("keypress", onKey)

    return () => renderer.keyInput.off("keypress", onKey)
  },
})

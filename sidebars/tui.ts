/**
 * sidebars: a key to show or hide the left sidebar (the vertical session tabs).
 *
 * OpenCode has no built-in command for this, so the plugin flips `tabs.mode` in cli.json
 * between "off" and its last value. The TUI reloads cli.json on save.
 *
 * Command id: `sidebars.tabs.toggle` (default ctrl+l). Rebind it in cli.json under `keybinds`.
 * The right sidebar uses the built-in `session.sidebar.toggle`.
 */
import { Plugin } from "@opencode/plugin/tui"
import { readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const CLI_JSON = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode", "cli.json")

export default Plugin.define({
  id: "sidebars",
  setup(ctx) {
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
  },
})

/**
 * vi-mode: basic vi modes for the OpenCode prompt.
 *
 * Esc in the prompt enters NORMAL mode (block cursor, mode name in the footer).
 * Esc again while in NORMAL passes through, so a double Esc still interrupts a running session.
 * Enter in NORMAL submits the prompt and goes back to INSERT.
 *
 * NORMAL:
 *   move:   h j k l  w b  0 ^ $  gg G
 *   insert: i a I A o O s S C cc cw
 *   edit:   x X dd D dw db yy p P u ctrl+r
 *   select: v (characters)  V (lines)
 * VISUAL / VISUAL LINE:
 *   the same moves, then d x (delete) y (copy) c (change) p (replace), Esc or v/V to cancel
 *
 * Copy and delete put the text on the system clipboard, and p/P paste from it (like vim's
 * clipboard=unnamedplus). Copied lines end with a newline, so they paste back as lines.
 *
 * It works on the focused prompt editor directly (renderer.currentFocusedEditor). That object is
 * not part of the official plugin API, so an OpenCode update may break this plugin.
 */
import { Plugin } from "@opencode/plugin/tui"
import { createSignal, Show } from "solid-js"
import { spawnSync } from "node:child_process"

// The subset of the OpenTUI editor renderable this plugin uses.
type Editor = {
  plainText: string
  cursorOffset: number
  cursorStyle: unknown
  insertText(text: string): void
  deleteChar(): void
  deleteToLineEnd(): void
  deleteWordForward(): void
  deleteWordBackward(): void
  moveCursorLeft(): void
  moveCursorRight(): void
  moveCursorUp(): void
  moveCursorDown(): void
  moveWordForward(): void
  moveWordBackward(): void
  undo(): void
  redo(): void
  setSelection(start: number, end: number): void
  resetSelection(): void
  deleteSelectedText(): void
  emit?(event: string, value: string): void
}

type Mode = "insert" | "normal" | "visual" | "vline"
type Command = { bind: string; run: () => void | false }

const LABEL: Record<Mode, string> = { insert: "", normal: "NORMAL", visual: "VISUAL", vline: "VISUAL LINE" }

// System clipboard commands per platform: [copy, paste].
const CLIPBOARD: Record<string, [string[], string[]]> = {
  darwin: [["pbcopy"], ["pbpaste"]],
  win32: [
    ["powershell", "-NoProfile", "-Command", "Set-Clipboard -Value ([Console]::In.ReadToEnd())"],
    ["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
  ],
  linux: process.env.WAYLAND_DISPLAY
    ? [["wl-copy"], ["wl-paste", "--no-newline"]]
    : [
        ["xclip", "-selection", "clipboard"],
        ["xclip", "-selection", "clipboard", "-o"],
      ],
}

const writeClipboard = (text: string) => {
  const cmd = CLIPBOARD[process.platform]?.[0]
  if (cmd) spawnSync(cmd[0], cmd.slice(1), { input: text })
}

// Returns undefined when there is no clipboard tool, so the caller can use its own register.
const readClipboard = () => {
  const cmd = CLIPBOARD[process.platform]?.[1]
  if (!cmd) return undefined
  const result = spawnSync(cmd[0], cmd.slice(1), { encoding: "utf8" })
  if (result.status !== 0 || typeof result.stdout !== "string") return undefined
  const text = result.stdout.replace(/\r\n/g, "\n")
  // PowerShell always adds one newline after its output.
  return process.platform === "win32" ? text.replace(/\n$/, "") : text
}

// Keys that may be typed as plain text. In NORMAL and VISUAL, the unused ones are swallowed.
const PRINTABLE = [..."abcdefghijklmnopqrstuvwxyz0123456789`-=[]\\;',./"]

export default Plugin.define({
  id: "vi-mode",
  setup(ctx) {
    const [mode, setMode] = createSignal<Mode>("insert")
    let editor: Editor | undefined
    let savedCursor: unknown
    // Copies go to the system clipboard. This register is the fallback when no clipboard tool works.
    let register = { text: "", linewise: false }

    // Lines are copied with a trailing newline, so they paste as lines here and in other apps.
    const save = (text: string, linewise: boolean) => {
      register = { text, linewise }
      writeClipboard(linewise ? text + "\n" : text)
    }

    const load = () => {
      const clip = readClipboard()
      if (clip === undefined) return register
      return clip.endsWith("\n") ? { text: clip.slice(0, -1), linewise: true } : { text: clip, linewise: false }
    }
    // Visual selection: anchor is where v/V was pressed, head follows the cursor.
    let anchor = 0
    let head = 0

    const focused = () => (ctx.renderer as any).currentFocusedEditor as Editor | null | undefined

    // ---- text helpers (offsets into plainText) ----

    const lineAt = (text: string, off: number) => {
      const start = text.lastIndexOf("\n", off - 1) + 1
      const nl = text.indexOf("\n", off)
      return { start, end: nl === -1 ? text.length : nl }
    }
    const line = (ed: Editor) => ({ text: ed.plainText, off: ed.cursorOffset, ...lineAt(ed.plainText, ed.cursorOffset) })
    const lastChar = (ed: Editor) => {
      const { start, end } = line(ed)
      return Math.max(start, end - 1)
    }
    const firstNonBlank = (ed: Editor) => {
      const { text, start, end } = line(ed)
      let i = start
      while (i < end && (text[i] === " " || text[i] === "\t")) i++
      return i
    }

    // Prompt listens to "input" to keep its draft in sync. Selection edits don't emit it.
    const synced = (ed: Editor) => ed.emit?.("input", ed.plainText)

    // Deletes text[from, to) as one undo step and returns it.
    const cut = (ed: Editor, from: number, to: number) => {
      const removed = ed.plainText.slice(from, to)
      if (from >= to) return removed
      ed.setSelection(from, to)
      ed.deleteSelectedText()
      ed.cursorOffset = from
      synced(ed)
      return removed
    }

    // Range of a whole-line delete: the lines plus one newline, so no empty line is left.
    const lineCutRange = (text: string, start: number, end: number) =>
      end < text.length ? [start, end + 1] : start > 0 ? [start - 1, end] : [start, end]

    // ---- modes ----

    const toNormal = (ed: Editor) => {
      if (mode() === "insert") {
        editor = ed
        savedCursor = ed.cursorStyle
        ed.cursorStyle = { style: "block", blinking: false }
        if (ed.cursorOffset > line(ed).start) ed.moveCursorLeft()
      } else {
        ed.cursorOffset = head
      }
      setMode("normal")
    }

    const toInsert = () => {
      editor?.resetSelection()
      if (editor && savedCursor !== undefined) editor.cursorStyle = savedCursor
      setMode("insert")
    }

    const toVisual = (ed: Editor, next: "visual" | "vline") => {
      if (mode() === "normal") anchor = head = ed.cursorOffset
      setMode(next)
      paint(ed)
    }

    // Visual bounds as [start, end) offsets.
    const visualRange = (ed: Editor) => {
      const text = ed.plainText
      const lo = Math.min(anchor, head)
      const hi = Math.max(anchor, head)
      if (mode() === "vline") return [lineAt(text, lo).start, lineAt(text, hi).end]
      return [lo, Math.min(hi + 1, text.length)]
    }

    const paint = (ed: Editor) => {
      const [start, end] = visualRange(ed)
      ed.setSelection(start, end)
    }

    // Runs fn only when the plugin owns the focused prompt in one of the given modes.
    const when =
      (modes: Mode[], fn: (ed: Editor) => void): (() => void | false) =>
      () => {
        const ed = focused()
        if (!modes.includes(mode()) || !ed || ed !== editor) return false
        fn(ed)
      }

    // ---- motions (shared by NORMAL and VISUAL) ----

    const motions: Record<string, (ed: Editor) => void> = {
      h: (ed) => line(ed).off > line(ed).start && ed.moveCursorLeft(),
      l: (ed) => line(ed).off < lastChar(ed) && ed.moveCursorRight(),
      j: (ed) => ed.moveCursorDown(),
      k: (ed) => ed.moveCursorUp(),
      w: (ed) => ed.moveWordForward(),
      b: (ed) => ed.moveWordBackward(),
      "0": (ed) => (ed.cursorOffset = line(ed).start),
      "^,shift+^,shift+6": (ed) => (ed.cursorOffset = firstNonBlank(ed)),
      "$,shift+$,shift+4": (ed) => (ed.cursorOffset = lastChar(ed)),
      gg: (ed) => (ed.cursorOffset = 0),
      "shift+g,G": (ed) => (ed.cursorOffset = ed.plainText.lastIndexOf("\n") + 1),
    }

    const normalMotions: Command[] = Object.entries(motions).map(([bind, move]) => ({
      bind,
      run: when(["normal"], move),
    }))

    // In VISUAL, move the head from its own spot, then repaint the selection.
    const visualMotions: Command[] = Object.entries(motions).map(([bind, move]) => ({
      bind,
      run: when(["visual", "vline"], (ed) => {
        ed.cursorOffset = head
        move(ed)
        head = ed.cursorOffset
        paint(ed)
      }),
    }))

    // ---- NORMAL ----

    const insertAfter = (fn: (ed: Editor) => void) =>
      when(["normal"], (ed) => {
        fn(ed)
        toInsert()
      })

    const normal: Command[] = [
      ...normalMotions,
      { bind: "v", run: when(["normal"], (ed) => toVisual(ed, "visual")) },
      { bind: "shift+v,V", run: when(["normal"], (ed) => toVisual(ed, "vline")) },

      { bind: "i", run: insertAfter(() => {}) },
      { bind: "a", run: insertAfter((ed) => line(ed).off < line(ed).end && ed.moveCursorRight()) },
      { bind: "shift+i,I", run: insertAfter((ed) => (ed.cursorOffset = firstNonBlank(ed))) },
      { bind: "shift+a,A", run: insertAfter((ed) => (ed.cursorOffset = line(ed).end)) },
      {
        bind: "o",
        run: insertAfter((ed) => {
          ed.cursorOffset = line(ed).end
          ed.insertText("\n")
        }),
      },
      {
        bind: "shift+o,O",
        run: insertAfter((ed) => {
          const { start } = line(ed)
          ed.cursorOffset = start
          ed.insertText("\n")
          ed.cursorOffset = start
        }),
      },
      { bind: "s", run: insertAfter((ed) => ed.deleteChar()) },
      { bind: "shift+s,S,cc", run: insertAfter((ed) => cut(ed, line(ed).start, line(ed).end)) },
      { bind: "shift+c,C", run: insertAfter((ed) => ed.deleteToLineEnd()) },
      { bind: "cw", run: insertAfter((ed) => ed.deleteWordForward()) },

      {
        bind: "x",
        run: when(["normal"], (ed) => {
          const { off, end } = line(ed)
          if (off >= end) return
          save(cut(ed, off, off + 1), false)
          ed.cursorOffset = Math.min(off, lastChar(ed))
        }),
      },
      {
        bind: "shift+x,X",
        run: when(["normal"], (ed) => {
          const { off, start } = line(ed)
          if (off > start) save(cut(ed, off - 1, off), false)
        }),
      },
      {
        bind: "dd",
        run: when(["normal"], (ed) => {
          const { text, start, end } = line(ed)
          save(text.slice(start, end), true)
          const [from, to] = lineCutRange(text, start, end)
          cut(ed, from, to)
          ed.cursorOffset = Math.min(from, ed.plainText.length)
        }),
      },
      { bind: "shift+d,D", run: when(["normal"], (ed) => ed.deleteToLineEnd()) },
      { bind: "dw", run: when(["normal"], (ed) => ed.deleteWordForward()) },
      { bind: "db", run: when(["normal"], (ed) => ed.deleteWordBackward()) },
      {
        bind: "yy",
        run: when(["normal"], (ed) => {
          const { text, start, end } = line(ed)
          save(text.slice(start, end), true)
        }),
      },
      {
        bind: "p",
        run: when(["normal"], (ed) => {
          const reg = load()
          if (!reg.text) return
          const { off, end } = line(ed)
          if (reg.linewise) {
            ed.cursorOffset = end
            ed.insertText("\n" + reg.text)
            ed.cursorOffset = end + 1
            return
          }
          ed.cursorOffset = Math.min(off + 1, end)
          ed.insertText(reg.text)
          ed.moveCursorLeft()
        }),
      },
      {
        bind: "shift+p,P",
        run: when(["normal"], (ed) => {
          const reg = load()
          if (!reg.text) return
          if (reg.linewise) {
            const { start } = line(ed)
            ed.cursorOffset = start
            ed.insertText(reg.text + "\n")
            ed.cursorOffset = start
            return
          }
          ed.insertText(reg.text)
          ed.moveCursorLeft()
        }),
      },
      { bind: "u", run: when(["normal"], (ed) => ed.undo()) },
      { bind: "ctrl+r", run: when(["normal"], (ed) => ed.redo()) },

      // Enter submits as usual, and the next prompt starts in INSERT.
      {
        bind: "return",
        run: () => {
          if (mode() === "normal") toInsert()
          return false
        },
      },
    ]

    // ---- VISUAL ----

    // Deletes the selection, copies it, and returns where it started.
    const cutVisual = (ed: Editor) => {
      const text = ed.plainText
      const [start, end] = visualRange(ed)
      const linewise = mode() === "vline"
      save(text.slice(start, end), linewise)
      const [from, to] = linewise ? lineCutRange(text, start, end) : [start, end]
      cut(ed, from, to)
      return from
    }

    const visual: Command[] = [
      ...visualMotions,
      {
        bind: "d,x",
        run: when(["visual", "vline"], (ed) => {
          head = Math.min(cutVisual(ed), Math.max(0, ed.plainText.length - 1))
          toNormal(ed)
        }),
      },
      {
        bind: "y",
        run: when(["visual", "vline"], (ed) => {
          const [start, end] = visualRange(ed)
          save(ed.plainText.slice(start, end), mode() === "vline")
          head = start
          toNormal(ed)
        }),
      },
      {
        bind: "c",
        run: when(["visual", "vline"], (ed) => {
          const linewise = mode() === "vline"
          const [start, end] = visualRange(ed)
          save(ed.plainText.slice(start, end), linewise)
          // Changing lines keeps one empty line to type into.
          cut(ed, start, end)
          toInsert()
        }),
      },
      {
        bind: "p",
        run: when(["visual", "vline"], (ed) => {
          const paste = load().text
          const [start, end] = visualRange(ed)
          cut(ed, start, end)
          ed.insertText(paste)
          head = start
          toNormal(ed)
        }),
      },
      { bind: "v", run: when(["visual", "vline"], (ed) => (mode() === "visual" ? toNormal(ed) : toVisual(ed, "visual"))) },
      {
        bind: "shift+v,V",
        run: when(["visual", "vline"], (ed) => (mode() === "vline" ? toNormal(ed) : toVisual(ed, "vline"))),
      },
      { bind: "escape", run: when(["visual", "vline"], (ed) => toNormal(ed)) },
    ]

    // Swallow every other printable key so it is not typed into the prompt.
    // One command per key, so a key name the keymap can't parse only drops that key.
    const swallow = (commands: Command[], modes: Mode[], prefixes: string[]) => {
      const used = new Set(commands.flatMap((c) => c.bind.split(",")))
      const keys = PRINTABLE.flatMap((k) => [k, /[a-z]/.test(k) ? `shift+${k}` : ""])
        .filter((k) => k && !used.has(k) && !prefixes.includes(k))
        .concat("space")
      return keys.map((bind) => ({ bind, run: when(modes, () => {}) }))
    }

    // Each layer is active in its own mode. Priority beats the built-in prompt bindings.
    ctx.keymap.layer(() => ({
      priority: 100,
      enabled: mode() === "normal",
      commands: [...normal, ...swallow(normal, ["normal"], ["g", "d", "c", "y"])],
    }))
    ctx.keymap.layer(() => ({
      priority: 100,
      enabled: mode() === "visual" || mode() === "vline",
      commands: [...visual, ...swallow(visual, ["visual", "vline"], ["g"])],
    }))

    // Esc in INSERT enters NORMAL. Without a focused prompt it falls through (interrupt, close autocomplete, ...).
    ctx.keymap.layer(() => ({
      priority: 100,
      enabled: mode() === "insert",
      commands: [
        {
          bind: "escape",
          run: () => {
            const ed = focused()
            if (!ed) return false
            toNormal(ed)
          },
        },
      ],
    }))
    // In NORMAL, Esc is not bound, so it passes through (interrupt, close autocomplete, ...).

    // Losing focus (dialog, other tab) resets to INSERT.
    const onFocus = () => {
      if (mode() !== "insert" && focused() !== editor) toInsert()
    }
    ;(ctx.renderer as any).on?.("focused_renderable", onFocus)

    ctx.ui.slot({
      append: "prompt.footer.status",
      render: () => (
        <Show when={mode() !== "insert"}>
          <text fg={ctx.theme.text.base}>{LABEL[mode()]}</text>
        </Show>
      ),
    })

    return () => (ctx.renderer as any).off?.("focused_renderable", onFocus)
  },
})

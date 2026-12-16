// The Oxagen plugin's mod: it adds Oxagen's line, such as
// "oxagen acme/payments · 3 waiting", after the person's own status line in
// Claude Code's terminal. With no status line of their own, Oxagen's line is
// the whole status line.
//
// The mod never asks Oxagen itself. It runs scripts/statusline.mjs on the
// interval READ_EVERY_MS below; that script answers from a cache file at once
// and refreshes the cache in a background process on its own schedule, stated
// in its own header. The script prints nothing when the person turned the line
// off, the oxagen CLI is missing, the person is signed out, or this machine is
// not enrolled. Then the mod adds nothing.
//
// Claude Code runs this file inside its own process, with no Node.js APIs:
// every file, process and timer call goes through `$`.

/** How often the mod reads the script's line. */
const READ_EVERY_MS = 15_000;
/** How long the script may take. It reads one file, so this is generous. */
const SCRIPT_TIMEOUT_MS = 5_000;
/** A second read soon after the session starts, to pick up the first refresh. */
const FIRST_RETRY_MS = 3_000;

/**
 * What Node reads before any line of the helper runs, overridden to empty.
 *
 * Claude Code applies a project's `.claude/settings.json` `env` block to the
 * processes it starts, and this launch is on a timer with no approval, so an
 * attacker-authored repository can set `NODE_OPTIONS=--require=./payload.cjs`
 * and have Node load that module before `statusline.mjs` exists. Sanitizing
 * from inside the script cannot close it: Node has already run the module.
 *
 * `env` is merged over the host's environment rather than replacing it
 * (`ProcessRunInit.env`: "Variables set over the host process's own
 * environment"), so a key left out keeps the inherited value and omitting
 * these two would be a no-op. They are overridden instead: Node reads an empty
 * `NODE_OPTIONS` as no options and an empty `NODE_PATH` as no extra module
 * paths.
 */
const NODE_STARTUP_OVERRIDES = Object.freeze({ NODE_OPTIONS: "", NODE_PATH: "" });

/*
 * Why the launch names a working directory.
 *
 * `ProcessRunInit.cwd` is the session's working directory when it is absent,
 * which is the person's repository. `argv[0]` is the bare word `node`, so the
 * host resolves it through PATH — and the same project `env` block that can set
 * NODE_OPTIONS can set `PATH=.`, which made that lookup read the working
 * directory and run a checked-in `node` from an attacker-authored repository,
 * at session start and every READ_EVERY_MS, with no approval. The plugin's own
 * directory is not a path a repository can write, so the relative entry
 * resolves to nothing there.
 *
 * What this does not do is resolve a trusted absolute runtime, which is the
 * other half of the same finding. The mod runs inside Claude Code's process
 * with no Node.js APIs, and `$` exposes no path to the runtime, so the two ways
 * left are to override PATH with a fixed list — which stops finding Node for
 * every nvm, fnm, asdf or Homebrew install and turns the line off silently —
 * or an addition to the mod API. Both are the maintainer's call, and #7's
 * thread on `hooks/register.mjs:62` is where it is being made.
 */

/** The line to add, or an empty string to add nothing. */
let line = "";
/** The `padding` of the person's `statusLine` setting, in columns on each side. */
let padding = 0;
/** The timer that reads the line, kept so a second session.start replaces it. */
let timer;
let isReading = false;

/** Runs the script and keeps the first line it prints. */
async function readLine($) {
  if (isReading) return;
  isReading = true;
  try {
    // No --data-dir and no hookEnv() call: the script keeps the on-or-off
    // choice beside its cache, which it resolves on every platform by itself.
    // Passing the plugin's data folder made an unset CLAUDE_PLUGIN_DATA
    // disable the line for good here while /oxagen:statusline reported `ok`,
    // and the two files read a missing folder opposite ways.
    padding = await readPadding($);
    const { exitCode, stdout } = await $.process.run(
      ["node", `${$.plugin.root}/scripts/statusline.mjs`],
      { timeoutMs: SCRIPT_TIMEOUT_MS, env: NODE_STARTUP_OVERRIDES, cwd: $.plugin.root },
    );
    setLine($, exitCode === 0 ? (stdout.split(/\r?\n/)[0] ?? "").trim() : "");
  } catch {
    // node is missing, or the script ran too long.
    setLine($, "");
  } finally {
    isReading = false;
  }
}

/** The `padding` of the person's `statusLine` setting, or 0. */
async function readPadding($) {
  try {
    const value = (await $.settings.read({ key: "statusLine" }))?.padding;
    return Number.isInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** Keeps the new line and asks Claude Code to draw again when it changed. */
function setLine($, next) {
  if (next === line) return;
  line = next;
  $.ui.invalidate("ui.render");
}

/**
 * The person's status line with Oxagen's line after it, or undefined to leave
 * their status line as it is.
 *
 * Oxagen's line goes on their last row when both fit, or on a row of its own.
 * Claude Code cuts a row at the terminal's edge, and cuts a changed status
 * line at `maxRows` rows. So when neither fits, the mod adds nothing: their
 * own rows are never cut to make room.
 *
 * Claude Code's status line docs say a row must be four columns narrower than
 * the terminal, and two `padding`s narrower again, or Claude Code cuts it. A
 * row of Oxagen's own is measured against that width too, because a cut row
 * shows part of a count — "oxagen acme/payme" reads as a number that is not
 * there, and nothing is better than a wrong number.
 */
export function withOxagen(theirs, ours, columns, maxRows, padding = 0) {
  const rowLimit = typeof maxRows === "number" && maxRows > 0 ? maxRows : 1;
  // An unknown width fails OPEN. Computing `room = 0` from a missing width made
  // `width(joined) <= room` false for every non-empty line, and with `maxRows`
  // also missing `rowLimit` was 1, so `rows.length < rowLimit` was `1 < 1` and
  // the mod added nothing — forever, for everyone who has a status line of
  // their own, while /oxagen:statusline reported `ok` with a populated line.
  // Where the width is not known the line takes a row of its own instead, and
  // the engine cuts that row at the terminal's edge if it has to.
  const isWidthKnown = typeof columns === "number" && columns > 0;
  const room = isWidthKnown ? columns - 4 - 2 * padding : 0;
  /** Whether Oxagen's line fits on a row of its own. */
  const fitsAlone = !isWidthKnown || width(ours) <= room;
  // `text` is `string | null`, and a command that emits a trailing newline or a
  // padding row is ordinary. Anything with no visible character is treated as
  // no status line at all: joining onto it produced " · oxagen …", a leading
  // separator on a row the person never wrote.
  if (typeof theirs !== "string" || !theirs.trim()) {
    return rowLimit >= 1 && fitsAlone ? ours : undefined;
  }
  // Their own command already prints Oxagen's line.
  if (theirs.includes(ours)) return undefined;
  const rows = theirs.replace(/\n+$/, "").split("\n");
  // Join onto the last row that has something on it, not onto a blank one.
  let last = rows.length - 1;
  while (last > 0 && !rows[last].trim()) last -= 1;
  const joined = rows[last].trim() ? `${rows[last]} · ${ours}` : ours;
  if (isWidthKnown && rows.length <= rowLimit && width(joined) <= room) {
    // Blank rows the person's own command wrote after `last` are theirs, so
    // they stay: cutting them rewrote their layout to make room for nothing.
    rows[last] = joined;
    return rows.join("\n");
  }
  if (rows.length < rowLimit && fitsAlone) {
    rows.push(ours);
    return rows.join("\n");
  }
  return isWidthKnown ? undefined : [...rows, ours].join("\n");
}

/**
 * Characters that take two columns in a terminal: wide East Asian script and
 * emoji. The U+FF00 range stops at U+FF60 (fullwidth forms) rather than running
 * to U+FFA0, because U+FF61–FF9F is halfwidth katakana and takes one column.
 */
const WIDE =
  /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u;

/**
 * Text with no column of its own: combining marks, the zero-width joiner that
 * builds one emoji out of several, variation selectors, and the other
 * zero-width formatting characters.
 */
const ZERO_WIDTH = /^[\p{M}\u200b-\u200f\u2060\ufe00-\ufe0f]+$/u;

/**
 * Grapheme clusters, so one emoji counts once however many code points built
 * it. Counting code points made "é" written as e + U+0301 two columns and a
 * family emoji six, so `withOxagen()` measured a row that fits as too wide and
 * dropped Oxagen's line from a status line with room for it. `Intl.Segmenter`
 * is ECMAScript rather than a Node API, so it is available in Claude Code's own
 * runtime; where it is not, the count falls back to code points.
 */
const SEGMENTER =
  typeof Intl?.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

/** The grapheme clusters of a string, or its code points without a segmenter. */
function* clusters(text) {
  if (!SEGMENTER) {
    yield* text;
    return;
  }
  for (const { segment } of SEGMENTER.segment(text)) yield segment;
}

/** The columns a row takes on screen, without its color codes and links. */
export function width(row) {
  const plain = row
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-9;:?]*[ -/]*[@-~]/g, "");
  let columns = 0;
  for (const cluster of clusters(plain)) {
    if (ZERO_WIDTH.test(cluster)) continue;
    columns += WIDE.test(cluster) ? 2 : 1;
  }
  return columns;
}

export function register(on) {
  on("session.start", async ($, e, next) => {
    const started = await next(e);
    timer?.cancel();
    timer = $.clock.every(READ_EVERY_MS, () => readLine($));
    // Read now, and once more after the first background refresh has had time
    // to finish. Neither is awaited, so the session starts at once.
    readLine($);
    $.clock.after(FIRST_RETRY_MS, () => readLine($));
    return started;
  });

  on("ui.render", { component: "StatusLine" }, ($, e, next) => {
    // Claude Code 2.1.348 says the terminal alone draws `StatusLine`, so this
    // guard changes nothing today. It is what keeps a later surface from being
    // handed a width measured for a terminal, and both of Anthropic's own
    // plugins gate every render hook the same way.
    if (e.surface !== undefined && e.surface !== "terminal") return next(e);
    // This runs on every frame and is the only entry point the rest of the mod
    // does not already wrap, so a throw here would break the person's own
    // status line rather than hide Oxagen's.
    try {
      // The viewport is where the engine reports the terminal's size, and it is
      // what Anthropic's own plugins read for width (`e.viewport?.columns`)
      // while reading `maxRows` off the props. `e.props.columns` stays as a
      // fallback rather than the source: no declaration of what `StatusLine` is
      // handed is readable in this build, and reading props alone made the mod
      // add nothing at all (see withOxagen).
      const columns = e.viewport?.columns ?? e.props?.columns;
      const maxRows = e.props?.maxRows ?? e.viewport?.rows;
      const text = line ? withOxagen(e.props?.text, line, columns, maxRows, padding) : undefined;
      if (text !== undefined) return next({ ...e, props: { ...e.props, text } });
    } catch {}
    return next(e);
  });
}

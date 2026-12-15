// The Oxagen plugin's mod: it adds Oxagen's line, such as
// "oxagen acme/payments · 3 waiting", after the person's own status line in
// Claude Code's terminal. With no status line of their own, Oxagen's line is
// the whole status line.
//
// The mod never asks Oxagen itself. Every 15 seconds it runs
// scripts/statusline.mjs, which answers from a cache file at once and
// refreshes that cache in a background process at most once a minute. The
// script prints nothing when the person turned the line off, the oxagen CLI is
// missing, the person is signed out, or this machine is not enrolled. Then the
// mod adds nothing.
//
// Claude Code runs this file inside its own process, with no Node.js APIs:
// every file, process and timer call goes through `$`.

/** How often the mod reads the script's line. */
const READ_EVERY_MS = 15_000;
/** How long the script may take. It reads one file, so this is generous. */
const SCRIPT_TIMEOUT_MS = 5_000;
/** A second read soon after the session starts, to pick up the first refresh. */
const FIRST_RETRY_MS = 3_000;

/** The line to add, or an empty string to add nothing. */
let line = "";
/** The plugin's data folder, which keeps the person's on or off choice. */
let dataDir = "";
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
    // The script reads the on or off choice from the plugin's data folder.
    // Without the folder the mod cannot tell whether the person turned the
    // line off, so it shows nothing.
    if (!dataDir) dataDir = (await $.process.hookEnv()).CLAUDE_PLUGIN_DATA ?? "";
    if (!dataDir) {
      setLine($, "");
      return;
    }
    padding = await readPadding($);
    const { exitCode, stdout } = await $.process.run(
      ["node", `${$.plugin.root}/scripts/statusline.mjs`, "--data-dir", dataDir],
      { timeoutMs: SCRIPT_TIMEOUT_MS },
    );
    setLine($, exitCode === 0 ? (stdout.split(/\r?\n/)[0] ?? "").trim() : "");
  } catch {
    // No data folder, node is missing, or the script ran too long.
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
 * the terminal, and two `padding`s narrower again, or Claude Code cuts it.
 */
function withOxagen(theirs, ours, columns, maxRows, padding = 0) {
  const rowLimit = typeof maxRows === "number" ? maxRows : 1;
  if (!theirs) return rowLimit >= 1 ? ours : undefined;
  // Their own command already prints Oxagen's line.
  if (theirs.includes(ours)) return undefined;
  const rows = theirs.replace(/\n+$/, "").split("\n");
  const joined = `${rows[rows.length - 1]} · ${ours}`;
  const room = typeof columns === "number" ? columns - 4 - 2 * padding : 0;
  if (rows.length <= rowLimit && width(joined) <= room) {
    rows[rows.length - 1] = joined;
    return rows.join("\n");
  }
  if (rows.length < rowLimit) {
    rows.push(ours);
    return rows.join("\n");
  }
  return undefined;
}

/** Characters that take two columns in a terminal: wide East Asian script and emoji. */
const WIDE =
  /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u;

/** The columns a row takes on screen, without its color codes and links. */
function width(row) {
  const plain = row
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-9;:?]*[ -/]*[@-~]/g, "");
  let columns = 0;
  for (const character of plain) columns += WIDE.test(character) ? 2 : 1;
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
    const text = line ? withOxagen(e.props.text, line, e.props.columns, e.props.maxRows, padding) : undefined;
    return text === undefined ? next(e) : next({ ...e, props: { ...e.props, text } });
  });
}

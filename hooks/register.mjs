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
/** The timer that reads the line, kept so a second session.start replaces it. */
let timer;
let isReading = false;

/** Runs the script and keeps the first line it prints. */
async function readLine($) {
  if (isReading) return;
  isReading = true;
  try {
    // The script keeps the on or off choice in the plugin's data folder.
    let dataDir = "";
    try {
      dataDir = (await $.process.hookEnv()).CLAUDE_PLUGIN_DATA ?? "";
    } catch {
      // No data folder: the script treats the line as on.
    }
    const argv = ["node", `${$.plugin.root}/scripts/statusline.mjs`];
    if (dataDir) argv.push("--data-dir", dataDir);
    const { exitCode, stdout } = await $.process.run(argv, { timeoutMs: SCRIPT_TIMEOUT_MS });
    setLine($, exitCode === 0 ? (stdout.split(/\r?\n/)[0] ?? "").trim() : "");
  } catch {
    // node is missing, or the script ran too long.
    setLine($, "");
  } finally {
    isReading = false;
  }
}

/** Keeps the new line and asks Claude Code to draw again when it changed. */
function setLine($, next) {
  if (next === line) return;
  line = next;
  $.ui.invalidate("ui.render");
}

/**
 * The person's status line with Oxagen's line after it: on the same row when
 * both fit, or on a row of its own. Claude Code cuts a row at the terminal's
 * edge, so a joined row that is too wide would lose Oxagen's line.
 */
function withOxagen(theirs, ours, columns) {
  if (!theirs) return ours;
  // Their own command already prints Oxagen's line.
  if (theirs.includes(ours)) return theirs;
  const rows = theirs.replace(/\n+$/, "").split("\n");
  const joined = `${rows[rows.length - 1]} · ${ours}`;
  // Claude Code leaves four columns for its own spacing.
  if (typeof columns === "number" && width(joined) <= columns - 4) {
    rows[rows.length - 1] = joined;
  } else {
    rows.push(ours);
  }
  return rows.join("\n");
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
    if (!line) return next(e);
    return next({ ...e, props: { ...e.props, text: withOxagen(e.props.text, line, e.props.columns) } });
  });
}

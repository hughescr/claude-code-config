#!/usr/bin/env bun
// Waits, with a time limit, for a command in a Zellij pane to exit, to print some text, or to go quiet.
// Zellij's own exit codes cannot say whether a session or pane exists, so this reads list-panes itself.
import { parseArgs } from 'node:util';

const USAGE = `usage: bun wait.ts SESSION --timeout SECONDS [--text REGEX | --idle SECONDS] [--pane-id terminal_N] [--lines N]

Without --text: waits for the command to exit. With --text: waits until REGEX matches the pane's text.
With --idle: waits until the pane's text has not changed for that long, such as at a prompt.
Prints one result line, then the last N lines of the pane (default 20, 0 for none).

exit 0    the command exited 0, the text appeared, or the output went quiet
     1    the command failed (the result line has its status; unknown means that a signal ended it)
     2    bad usage, inside the Bash sandbox, or Zellij gave an answer that could not be read
     3    the command exited before the text appeared or the output went quiet
     4    no such pane, or it was closed
     5    no running session of that name, or it ended
     124  time limit reached; the command is still running`;

const POLL_MS = 250;
/** A new session answers with no panes for about 0.1 s, so something missing is given this long to appear. */
const GRACE_MS = 2000;
/** A Zellij call that takes longer than this is stuck. */
const CALL_MS = 5000;

type Pane = { id: number; is_plugin: boolean; exited: boolean; exit_status: number | null };
type Look = { kind: 'pane'; pane: Pane } | { kind: 'no-pane' } | { kind: 'no-session' } | { kind: 'unreadable'; detail: string };

function fail(code: number, message: string): never {
    console.error(`wait: ${message}`);
    process.exit(code);
}

function readArgs() {
    try {
        const { values, positionals } = parseArgs({
            allowPositionals: true,
            options: {
                timeout: { type: 'string' }, text: { type: 'string' }, idle: { type: 'string' }, 'pane-id': { type: 'string', default: 'terminal_0' },
                lines: { type: 'string', default: '20' },
            },
        });
        const [session, ...rest] = positionals;
        if (!session || rest.length > 0) throw new Error('give exactly one session name');
        const timeout = Number(values.timeout);
        if (!(timeout > 0)) throw new Error('--timeout needs a number of seconds above 0');
        const id = /^(?:terminal_)?(\d+)$/.exec(values['pane-id'])?.[1];
        if (id === undefined) throw new Error('--pane-id needs terminal_N');
        const lines = Number(values.lines);
        if (!Number.isInteger(lines) || lines < 0) throw new Error('--lines needs a whole number');
        if (values.text === '') throw new Error('--text must not be empty');
        const idle = values.idle === undefined ? undefined : Number(values.idle);
        if (idle !== undefined && !(idle > 0)) throw new Error('--idle needs a number of seconds above 0');
        if (idle !== undefined && values.text !== undefined) throw new Error('use --text or --idle, not both');
        const text = values.text === undefined ? undefined : new RegExp(values.text, 'm');
        return { session, timeout, id: Number(id), lines, text, idle };
    } catch (error) {
        return fail(2, `${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    }
}

function zellij(session: string, ...args: string[]) {
    const r = Bun.spawnSync(['zellij', '--session', session, 'action', ...args], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: CALL_MS });
    return { out: r.stdout.toString(), err: r.stderr.toString(), code: r.exitCode };
}

function look(session: string, id: number): Look {
    const { out, err, code } = zellij(session, 'list-panes', '--json', '--all');
    if (/not found|no active session/i.test(err + (out.startsWith('[') ? '' : out))) return { kind: 'no-session' };
    if (out.trim() === '') return { kind: 'unreadable', detail: `list-panes printed nothing (exit ${code}) ${err.trim()}` };
    try {
        const pane = (JSON.parse(out) as Pane[]).find(p => !p.is_plugin && p.id === id);
        return pane ? { kind: 'pane', pane } : { kind: 'no-pane' };
    } catch {
        return { kind: 'unreadable', detail: out.slice(0, 200) };
    }
}

if (process.env.SANDBOX_RUNTIME) {
    fail(2, 'this is running inside the Bash sandbox, where live Zellij sessions cannot be seen. Run it again outside the sandbox.');
}
const { session, timeout, id, lines, text, idle } = readArgs();
const name = `terminal_${id}`;
const screen = () => zellij(session, 'dump-screen', '--full', '--pane-id', name).out;

function finish(code: number, result: string, content = screen()): never {
    console.log(`result=${result} session=${session} pane=${name}`);
    const tail = content.split('\n').filter(line => line.trim() !== '').slice(-lines);
    if (lines > 0 && tail.length > 0) console.log(tail.join('\n'));
    process.exit(code);
}

const deadline = performance.now() + timeout * 1000;
let lastSeen = performance.now();
let quiet = { content: '', since: performance.now() };
for (;;) {
    // The state is read before the text, so text printed just before an exit is never missed.
    const now = look(session, id);
    if (now.kind === 'pane') {
        lastSeen = performance.now();
        const status = now.pane.exit_status ?? 'unknown';
        if (text) {
            const content = screen();
            if (text.test(content)) finish(0, now.pane.exited ? `text (then exited, status=${status})` : 'text', content);
            if (now.pane.exited) finish(3, `exited-before-text status=${status}`, content);
        } else if (idle !== undefined) {
            const content = screen();
            if (now.pane.exited) finish(3, `exited-before-idle status=${status}`, content);
            if (content !== quiet.content) quiet = { content, since: performance.now() };
            if (performance.now() - quiet.since >= idle * 1000) finish(0, `idle for=${idle}s`, content);
        } else if (now.pane.exited) {
            finish(status === 0 ? 0 : 1, `exited status=${status}`);
        }
    } else if (performance.now() - lastSeen > GRACE_MS) {
        if (now.kind === 'no-session') fail(5, `no running session named ${session} (never started, or ended during the wait)`);
        if (now.kind === 'no-pane') fail(4, `no pane ${name} in session ${session} (never existed, or was closed)`);
        fail(2, `could not read the panes of session ${session}: ${now.detail}`);
    }
    if (performance.now() >= deadline) {
        if (now.kind !== 'pane') fail(now.kind === 'no-session' ? 5 : now.kind === 'no-pane' ? 4 : 2, `time limit reached and ${session} ${name} was not found (${now.kind})`);
        finish(124, `timeout after=${timeout}s`);
    }
    await Bun.sleep(POLL_MS);
}

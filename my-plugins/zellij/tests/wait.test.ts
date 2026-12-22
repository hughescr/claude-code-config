import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import path from 'node:path';

// Runs the helper against real, throwaway Zellij sessions. Run it outside the Bash sandbox:
//   bun test my-plugins/zellij/tests

const HELPER = path.join(import.meta.dir, '..', 'scripts', 'wait.ts');
const PREFIX = `zjwait-${process.pid}`;
const created: string[] = [];

async function run(cmd: string[], env: Record<string, string | undefined> = process.env) {
    const child = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'pipe', stdin: 'ignore', env });
    const [out, err, code] = await Promise.all([
        new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ]);
    return { out, err, code };
}

async function start(name: string, script: string): Promise<string> {
    const session = `${PREFIX}-${name}`;
    created.push(session);
    const { code, err } = await run(['zellij', 'attach', '--create-background', session, '--', 'bash', '-c', script]);
    if (code !== 0) throw new Error(`could not start ${session}: ${err}`);
    return session;
}

const wait = (...args: string[]) => run([process.execPath, HELPER, ...args]);

beforeAll(() => {
    if (process.env.SANDBOX_RUNTIME) throw new Error('run these tests outside the Bash sandbox');
});

afterAll(async () => {
    await Promise.all(created.map(s => run(['zellij', 'delete-session', '--force', s])));
    const left = (await run(['zellij', 'list-sessions', '--short'])).out.split('\n').filter(s => s.startsWith(PREFIX));
    expect(left).toEqual([]);
});

describe('waiting for the command to exit', () => {
    test.concurrent('success is 0', async () => {
        const r = await wait(await start('ok', 'echo all good; sleep 1'), '--timeout', '15');
        expect(r.code).toBe(0);
        expect(r.out).toContain('result=exited status=0');
        expect(r.out).toContain('all good');
    });
    test.concurrent('failure is 1 and names the status', async () => {
        const r = await wait(await start('bad', 'echo went wrong; sleep 1; exit 7'), '--timeout', '15');
        expect(r.code).toBe(1);
        expect(r.out).toContain('result=exited status=7');
        expect(r.out).toContain('went wrong');
    });
    test.concurrent('a command that had already finished is reported at once', async () => {
        const session = await start('past', 'exit 3');
        await Bun.sleep(1500);
        const r = await wait(session, '--timeout', '15');
        expect(r.code).toBe(1);
        expect(r.out).toContain('status=3');
    });
    test.concurrent('a command killed by a signal is a failure, not a success', async () => {
        const r = await wait(await start('sig', 'kill -9 $$'), '--timeout', '15');
        expect(r.code).toBe(1);
        expect(r.out).toContain('status=unknown');
    });
    test.concurrent('a mistyped command is a failure', async () => {
        const session = `${PREFIX}-typo`;
        created.push(session);
        await run(['zellij', 'attach', '--create-background', session, '--', 'no-such-command-xyz']);
        const r = await wait(session, '--timeout', '15');
        expect(r.code).toBe(1);
        expect(r.out).toContain('Command not found');
    });
    test.concurrent('timeout is 124 and leaves the command running', async () => {
        const session = await start('slow', 'echo still here; sleep 60');
        const r = await wait(session, '--timeout', '2');
        expect(r.code).toBe(124);
        expect(r.out).toContain('result=timeout');
        expect(r.out).toContain('still here');
        const panes = JSON.parse((await run(['zellij', '-s', session, 'action', 'list-panes', '--json', '--all'])).out);
        expect(panes.find((p: { is_plugin: boolean }) => !p.is_plugin).exited).toBe(false);
    });
});

describe('waiting for text', () => {
    test.concurrent('succeeds when the text appears', async () => {
        const r = await wait(await start('text', 'sleep 1; echo "ready on port 4000"; sleep 60'), '--text', 'ready on port \\d+', '--timeout', '15');
        expect(r.code).toBe(0);
        expect(r.out).toContain('result=text');
    });
    test.concurrent('finds text that has scrolled off the screen', async () => {
        const r = await wait(await start('scroll', 'echo NEEDLE; seq 1 500; sleep 60'), '--text', 'NEEDLE', '--timeout', '15');
        expect(r.code).toBe(0);
    });
    test.concurrent('finds text longer than the pane is wide', async () => {
        const r = await wait(await start('wide', `printf '%0100dEND\\n' 0; sleep 60`), '--text', '0{100}END', '--timeout', '15');
        expect(r.code).toBe(0);
    });
    test.concurrent('exit before the text is 3, even with status 0', async () => {
        const r = await wait(await start('early', 'echo nothing useful; sleep 1; exit 0'), '--text', 'ready', '--timeout', '15');
        expect(r.code).toBe(3);
        expect(r.out).toContain('result=exited-before-text status=0');
    });
    test.concurrent('text printed just before the exit still counts', async () => {
        const r = await wait(await start('last', 'sleep 1; echo ready; exit 0'), '--text', 'ready', '--timeout', '15');
        expect(r.code).toBe(0);
    });
    test.concurrent('timeout is 124', async () => {
        const r = await wait(await start('never', 'sleep 60'), '--text', 'ready', '--timeout', '2');
        expect(r.code).toBe(124);
    });
});

describe('waiting for the output to go quiet', () => {
    test.concurrent('succeeds at a prompt whose text is not known, and shows it', async () => {
        const r = await wait(await start('idle', 'for i in 1 2 3 4; do echo $i; sleep .5; done; read -p "Your name: " x'), '--idle', '2', '--timeout', '15');
        expect(r.code).toBe(0);
        expect(r.out).toContain('result=idle');
        expect(r.out).toContain('Your name:');
    });
    test.concurrent('exit before that is 3', async () => {
        const r = await wait(await start('idle-exit', 'sleep 1; exit 0'), '--idle', '5', '--timeout', '15');
        expect(r.code).toBe(3);
        expect(r.out).toContain('result=exited-before-idle status=0');
    });
    test.concurrent('output that never stops is a timeout', async () => {
        const r = await wait(await start('busy', 'while :; do date +%s%N; sleep .3; done'), '--idle', '2', '--timeout', '4');
        expect(r.code).toBe(124);
    });
});

describe('missing targets are loud', () => {
    test.concurrent('missing session is 5', async () => {
        const r = await wait(`${PREFIX}-none`, '--timeout', '15');
        expect(r.code).toBe(5);
        expect(r.err).toContain('no running session');
    });
    test.concurrent('missing pane is 4', async () => {
        const r = await wait(await start('nopane', 'sleep 60'), '--pane-id', 'terminal_99', '--timeout', '15');
        expect(r.code).toBe(4);
        expect(r.err).toContain('terminal_99');
    });
    test.concurrent('session deleted during the wait is 5, not a timeout', async () => {
        const session = await start('gone', 'sleep 60');
        const waiting = wait(session, '--timeout', '20');
        await Bun.sleep(2500);
        await run(['zellij', 'delete-session', '--force', session]);
        expect((await waiting).code).toBe(5);
    });
    test.concurrent('inside the sandbox it refuses to look', async () => {
        const r = await run([process.execPath, HELPER, 'any', '--timeout', '1'], { ...process.env, SANDBOX_RUNTIME: '1' });
        expect(r.code).toBe(2);
        expect(r.err).toContain('sandbox');
    });
    test.concurrent.each([
        [[]], [['s']], [['s', '--timeout', 'soon']], [['s', '--timeout', '0']], [['s', '--timeout', '5', '--text', '(']],
        [['s', '--timeout', '5', '--text', '']], [['s', '--timeout', '5', '--pane-id', 'plugin_1']], [['s', '--timeout', '5', '--nope']],
        [['s', '--timeout', '5', '--idle', '0']], [['s', '--timeout', '5', '--idle', '2', '--text', 'x']],
    ])('bad usage %j is 2', async args => {
        expect((await wait(...args)).code).toBe(2);
    });
});

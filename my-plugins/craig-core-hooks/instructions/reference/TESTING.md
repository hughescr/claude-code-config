# Tests of time, the DOM and concurrency

`bun:test` has a Jest-compatible API: `import { describe, test, expect, beforeEach, afterEach, jest, mock } from 'bun:test'`.

## Fake timers

Use fake timers wherever the test can control the clock (`setTimeout`, `setInterval`, `Date`): real ones are slow and flaky. Use real time only in an integration test that needs it.

- `jest.useFakeTimers()` in `beforeEach` and `jest.useRealTimers()` in `afterEach`, always both.
- `jest.advanceTimersByTime(ms)` moves the clock, `Date` included. `jest.runAllTimers()` runs until none is left, `jest.runOnlyPendingTimers()` leaves out the timers that those create, and `jest.clearAllTimers()` drops them without running.
- `jest.setSystemTime(new Date('2024-01-15T12:00:00Z'))` sets what `Date.now()` and `new Date()` give.
- Assert just before the time as well as after it: a debounced or delayed callback has not run yet, then has run exactly once with the last arguments.

## Concurrency

Fake timers are global to the process and affect all code in it. Tests that use them must not run in parallel with each other: put them in `describe.sequential`. A missing `afterEach` leaks fake time into later tests.

## DOM with happy-dom

Turn on fake timers, create a `Window`, and set `globalThis.window` and `globalThis.document` in `beforeEach`. Import the module under test inside the test with `await import(...)`, after the globals exist. Restore real timers and call `window.close()` in `afterEach`.

## Do the tests catch bugs?

Full coverage can still miss defects. Mutation testing finds tests that run code without asserting on its result, assertions that are too loose (truthiness instead of the exact value), and missing edge cases. See `STRYKER.md` beside this file.

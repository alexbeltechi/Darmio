import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSaveQueue } from "./save-queue";

/** A send whose saves finish only when told to, in any order. */
function controlledSend() {
  const sent: number[] = [];
  const open: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  const send = (value: number) =>
    new Promise<void>((resolve, reject) => {
      sent.push(value);
      open.push({ resolve, reject });
    });
  return { sent, open, send };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createSaveQueue", () => {
  it("sends one at a time and only the newest of those waiting", async () => {
    const { sent, open, send } = controlledSend();
    const queue = createSaveQueue(send);
    const done = queue.push(1);
    queue.push(2);
    queue.push(3);
    assert.deepEqual(sent, [1]);
    open[0].resolve();
    await tick();
    assert.deepEqual(sent, [1, 3]);
    open[1].resolve();
    await done;
    assert.equal(queue.busy, false);
  });

  it("an older failure isn't the latest, so nothing newer is rolled back", async () => {
    const { open, send } = controlledSend();
    const failures: Array<[number, boolean]> = [];
    const queue = createSaveQueue(send, (_e, value, isLatest) => failures.push([value, isLatest]));
    const done = queue.push(1);
    queue.push(2);
    open[0].reject(new Error("no"));
    await tick();
    open[1].reject(new Error("no"));
    await done;
    assert.deepEqual(failures, [
      [1, false],
      [2, true],
    ]);
  });

  it("counts every step when each is pushed from the last one pushed", async () => {
    const { sent, open, send } = controlledSend();
    const queue = createSaveQueue(send);
    let count = 0;
    const step = () => queue.push(++count);
    const done = step();
    step();
    step();
    open[0].resolve();
    await tick();
    open[1].resolve();
    await done;
    assert.equal(sent.at(-1), 3);
  });
});

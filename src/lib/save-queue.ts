/**
 * Saves that go one at a time, newest wins. While a save is out, a newer
 * value waits; a value pushed over a waiting one replaces it, so only the
 * latest is sent next. A failed save is reported with whether it was still
 * the latest, so the caller rolls back only a change nothing newer has
 * replaced. `push` resolves once the queue has nothing left to send.
 */
export function createSaveQueue<T>(
  send: (value: T) => Promise<void>,
  onFail: (error: unknown, value: T, isLatest: boolean) => void = () => {}
) {
  let latest: { value: T } | null = null;
  let waiting: { value: T } | null = null;
  let running: Promise<void> | null = null;

  async function run() {
    while (waiting) {
      const item = waiting;
      waiting = null;
      try {
        await send(item.value);
      } catch (error) {
        onFail(error, item.value, item === latest);
      }
    }
    running = null;
  }

  return {
    push(value: T): Promise<void> {
      latest = waiting = { value };
      running ??= run();
      return running;
    },
    /** Whether a save is out or waiting. */
    get busy() {
      return running !== null;
    },
  };
}

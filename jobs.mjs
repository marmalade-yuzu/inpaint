import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { chmod, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { webPush } from './webpush.mjs';

const week = 7 * 86400000;
const interrupted = 'Inpaint stopped before this edit finished. Open the input to try again.';
const pending = "status IN ('queued', 'running')";
const fields = 'id, created, filename, provider, prompt, status, progress, error, seen';
const privateFile = { flag: 'wx', mode: 0o600 };

// Only metadata goes in SQLite. Keep full-resolution images off the JS heap
// while waiting in the queue, and publish a job only after its input is on disk.
export async function openJobs(folder, { edit, notify, idle, tailHost, pushFetch }) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const database = join(folder, 'tasks.sqlite');
  const db = new DatabaseSync(database);
  if (process.platform !== 'win32') await chmod(database, 0o600);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, worker INTEGER NOT NULL,
      created INTEGER NOT NULL, filename TEXT NOT NULL, provider TEXT NOT NULL,
      prompt TEXT NOT NULL, status TEXT NOT NULL, progress TEXT DEFAULT '',
      error TEXT DEFAULT '', seen INTEGER DEFAULT 0
    )
  `);
  const push = tailHost ? webPush(db, tailHost, pushFetch) : null;
  let active,
    closed = false;
  const queue = [];
  const path = (id, file = '') => join(folder, id, file);
  const visible = `owner = ? AND (created > ? OR ${pending})`;
  const list = (owner) =>
    db
      .prepare(`SELECT ${fields} FROM jobs WHERE ${visible} ORDER BY created DESC, rowid DESC`)
      .all(owner, Date.now() - week);
  const find = (owner, id) =>
    db
      .prepare(`SELECT ${fields} FROM jobs WHERE ${visible} AND id = ?`)
      .get(owner, Date.now() - week, id);
  const removeFiles = (id) => rm(path(id), { recursive: true, force: true, maxRetries: 3 });
  async function remove(owner, id) {
    const finished = db
      .prepare(`SELECT 1 FROM jobs WHERE owner = ? AND id = ? AND NOT ${pending}`)
      .get(owner, id);
    if (!finished) return false;
    // Keep the record if a file is locked so a deletion can be retried.
    await removeFiles(id);
    if (!closed) db.prepare('DELETE FROM jobs WHERE owner = ? AND id = ?').run(owner, id);
    return true;
  }

  // Another launcher can still be processing an edit. Never replay a
  // possibly billed provider request after an unexpected shutdown.
  function recover() {
    for (const { worker } of db
      .prepare(`SELECT DISTINCT worker FROM jobs WHERE ${pending}`)
      .all()) {
      if (worker === process.pid) continue;
      try {
        process.kill(worker, 0);
      } catch (e) {
        if (e.code === 'ESRCH')
          db.prepare(
            `UPDATE jobs SET status = 'failed', error = ? WHERE worker = ? AND ${pending}`,
          ).run(interrupted, worker);
      }
    }
  }
  function prune() {
    const expired = db
      .prepare(
        `SELECT owner, id FROM (
      SELECT owner, id, created, row_number() OVER (
        PARTITION BY owner ORDER BY created DESC, rowid DESC
      ) AS position FROM jobs WHERE NOT ${pending}
    ) WHERE created <= ? OR position > 20`,
      )
      .all(Date.now() - week);
    return Promise.all(
      expired.map(({ owner, id }) =>
        remove(owner, id).catch(() => {
          console.error('Could not remove expired task. Will retry later.');
        }),
      ),
    );
  }
  recover();
  await prune();
  // Clean up interrupted writes without racing another launcher's upload.
  for (const id of await readdir(folder)) {
    if (!/^[0-9a-f-]{36}$/.test(id)) continue;
    const info = await stat(path(id)).catch(() => null);
    if (
      info &&
      info.mtimeMs < Date.now() - week &&
      !db.prepare('SELECT 1 FROM jobs WHERE id = ?').get(id)
    )
      await removeFiles(id).catch(() => {});
  }

  const cleanup = setInterval(prune, 5 * 60 * 1000).unref();
  const isBusy = () => !!active || queue.length > 0;
  function cancel(owner, id) {
    const changed = db
      .prepare(`UPDATE jobs SET status = 'cancelled' WHERE owner = ? AND id = ? AND ${pending}`)
      .run(owner, id);
    if (changed.changes && active?.id === id) active.controller.abort();
    if (changed.changes) prune();
    return !!changed.changes;
  }
  const finish = db.prepare(
    `UPDATE jobs SET status = ?, error = ?, progress = '' WHERE id = ? AND ${pending}`,
  );
  async function run() {
    if (active || closed) return;
    while (queue.length && !closed) {
      const { id, owner, language } = queue.shift();
      if (
        !db.prepare("UPDATE jobs SET status = 'running' WHERE id = ? AND status = 'queued'").run(id)
          .changes
      )
        continue;
      const controller = new AbortController();
      active = { id, controller };
      const progress = db.prepare(
        "UPDATE jobs SET progress = ? WHERE id = ? AND status = 'running'",
      );
      // A second launcher can cancel this process's job via the same database.
      const running = db.prepare("SELECT 1 FROM jobs WHERE id = ? AND status = 'running'");
      const check = setInterval(() => {
        if (closed || !running.get(id)) controller.abort();
      }, 1000).unref();
      let status = 'completed',
        error = '';
      try {
        const input = JSON.parse(await readFile(path(id, 'input'), 'utf8'));
        if (closed || !running.get(id)) controller.abort();
        controller.signal.throwIfAborted();
        const image = await edit(input, controller.signal, (text) => {
          if (!closed && !controller.signal.aborted) progress.run(text, id);
        });
        controller.signal.throwIfAborted();
        await writeFile(path(id, 'result'), image, privateFile);
      } catch (e) {
        status = 'failed';
        error = e.code ? 'Could not process this task.' : e.message;
      } finally {
        clearInterval(check);
        active = null;
      }
      if (closed) return;
      if (finish.run(status, error, id).changes) {
        try {
          if (language) notify(status, language);
          if (owner.startsWith('tail:')) push?.notify(owner, status);
        } catch {
          /* Delivery is best effort. */
        }
        prune();
      }
    }
    idle();
  }

  async function submit(owner, input, base, language) {
    const id = randomUUID();
    await mkdir(path(id), { mode: 0o700 });
    try {
      await writeFile(path(id, 'base'), base.stream(), privateFile);
      await writeFile(path(id, 'input'), JSON.stringify(input), privateFile);
      if (closed) throw Error('Stopped.');
      db.prepare(
        `INSERT INTO jobs (id, owner, worker, created, filename, provider, prompt, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'queued')`,
      ).run(id, owner, process.pid, Date.now(), input.filename, input.provider, input.prompt);
    } catch (e) {
      await removeFiles(id);
      throw e;
    }
    queue.push({ id, owner, language });
    run().catch((e) => console.error('Task queue error', e.message));
    return find(owner, id);
  }
  return {
    push,
    list,
    find,
    path,
    isBusy,
    submit,
    cancel,
    remove,
    recover,
    count() {
      return db.prepare(`SELECT count(*) AS count FROM jobs WHERE ${pending}`).get().count;
    },
    seen(owner, id) {
      db.prepare(`UPDATE jobs SET seen = 1 WHERE owner = ? AND id = ? AND NOT ${pending}`).run(
        owner,
        id,
      );
    },
    close() {
      closed = true;
      clearInterval(cleanup);
      push?.close();
      if (active) {
        finish.run('failed', interrupted, active.id);
        active.controller.abort();
      }
      for (const { id } of queue) finish.run('failed', interrupted, id);
      db.close();
    },
  };
}

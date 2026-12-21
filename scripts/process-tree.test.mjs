import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";
import { test } from "node:test";
import { stopProcessTree } from "./process-tree.mjs";

test("Windows shutdown stops the service spawned by a child process", { skip: process.platform !== "win32", timeout: 15000 }, async () => {
  const service = `require('node:net').createServer().listen(0, '127.0.0.1', function () { console.log(this.address().port); });`;
  const parent = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(service)}], { stdio: ['ignore', 'inherit', 'inherit'] }); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ["-e", parent], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const [data] = await once(child.stdout, "data");
    const port = Number(String(data).trim());
    assert.ok(port > 0);
    stopProcessTree(child);
    await once(child, "exit");
    const available = await new Promise(resolve => {
      const server = net.createServer();
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
    });
    assert.equal(available, true, "descendant must release its listening port");
  } finally { stopProcessTree(child); }
});

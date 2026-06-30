import { createRuntime } from "./bootstrap.js";
import { loadConfig } from "./config/index.js";

const config = loadConfig();
const runtime = await createRuntime({ config });
const server = runtime.app.listen(config.port, () => {
  console.info(`SmileCare Dental API listening on port ${config.port}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.info(`${signal} received; shutting down`);

  server.close(async (error) => {
    await runtime.close();
    process.exitCode = error ? 1 : 0;
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

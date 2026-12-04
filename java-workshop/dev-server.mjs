import { spawn } from "node:child_process";
import { resolve } from "node:path";

const args = process.argv.slice(2);
let host = "127.0.0.1";
let port = "7100";
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--host" && args[index + 1]) host = args[++index];
  else if (arg.startsWith("--host=")) host = arg.slice(7);
  else if (arg === "--port" && args[index + 1]) port = args[++index];
  else if (arg.startsWith("--port=")) port = arg.slice(7);
}
if (host === "0.0.0.0") host = "127.0.0.1";
const root = process.cwd();
const python = process.env.WORKSHOP_PYTHON || resolve(root, ".venv", "bin", "python3");
const child = spawn(python, [resolve(root, "backend/web.py")], {
  cwd: root,
  env: {
    ...process.env,
    HOST: host,
    PORT: port,
    WORKSHOP_DATABASE: resolve(root, ".data", "progress.sqlite3"),
  },
  stdio: "inherit",
});
const stop = () => { if (!child.killed) child.kill("SIGTERM"); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", code => { process.exitCode = code ?? 0; });

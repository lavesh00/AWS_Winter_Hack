// Starts the web app in LIVE mode against the local Java API (http://localhost:8787) with the stand-in sign-in.
// Start the API first:  java -cp services/api/target/thodasa-api.jar thodasa.api.local.LocalServer
import { spawn } from "node:child_process";
const env = { ...process.env, VITE_API_URL: "http://localhost:8787", VITE_DEV_AUTH: "true" };
const cmd = process.platform === "win32" ? "npm.cmd" : "npm";
const p = spawn(cmd, ["--prefix", "apps/web", "run", "dev", "--", "--port", "5174", "--strictPort"], { stdio: "inherit", env, shell: process.platform === "win32" });
p.on("exit", (c) => process.exit(c ?? 0));

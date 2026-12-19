// Builds the whole site in one go: the live app at the root, and the judge sandbox (no sign-up, no AWS) at /judge/.
// The sandbox is a second build of the same code with no API address, so it works on its own and plays the team's test clip.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const run = (args, env) => {
  const r = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["vite", "build", ...args], { stdio: "inherit", env: { ...process.env, ...env }, shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run([], {});                                                      // live: uses VITE_API_URL, VITE_COGNITO_* from the environment
rmSync("dist/demo", { recursive: true, force: true });            // the test clip is only served from the sandbox, not from the live app's root
run(["--base", "/judge/", "--outDir", "dist/judge", "--emptyOutDir", "false"], { VITE_API_URL: "", VITE_COGNITO_DOMAIN: "", VITE_COGNITO_CLIENT_ID: "", VITE_DEV_AUTH: "" });

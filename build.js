import fs from "fs";
import path from "path";
import { execSync, execFileSync } from "child_process";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "dist", "SILTBOUNT-Setup.exe");
const T1 = path.join(ROOT, "dist", "_p1.exe");
const T2 = path.join(ROOT, "dist", "_p2.exe");

const CANDIDATES = [
  "node_modules/resedit-cli/dist/cli.js",
  "node_modules/resedit-cli/bin/resedit.js",
  "node_modules/resedit-cli/bin/resedit"
];
const RE = CANDIDATES.find((p) => fs.existsSync(p));
if (!RE) throw new Error("resedit-cli introuvable, relance npm i");

function re(args) {
  execFileSync(process.execPath, [RE, ...args], { stdio: "inherit" });
}

function writeRetry(fn) {
  for (let i = 0; i < 40; i++) {
    try {
      return fn();
    } catch (e) {
      if (e.code !== "EBUSY" && e.code !== "EPERM") throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
  throw new Error("fichier verrouille apres 10 s");
}

fs.mkdirSync(path.join(ROOT, "dist"), { recursive: true });

// l'icone, le VersionInfo et le manifeste sont deja dans la base pkg : pkg ne doit plus etre retouche apres coup
execSync(`npx pkg . --targets node24-win-x64 --compress GZip --output "${OUT}"`, { stdio: "inherit" });

fs.copyFileSync(OUT, T1);
fs.copyFileSync(T1, T2);

if (process.env.SIGN === "1") {
  if (!fs.existsSync("cert.pfx")) throw new Error("SIGN=1 mais cert.pfx absent");
  const pass = process.env.SIGNPASS ?? "";
  re([T2, OUT, "--allow-shrink", "--sign", "--pfx", "cert.pfx", "--password", pass,
      "--timestamp", "http://timestamp.digicert.com"]);
  console.log("build signe");
} else {
  writeRetry(() => fs.copyFileSync(T2, OUT));
  console.log("build non signe");
}

try { fs.rmSync(T1, { force: true }); } catch {}
try { fs.rmSync(T2, { force: true }); } catch {}

console.log(execSync(`powershell -NoProfile -c "(Get-Item '${OUT}').VersionInfo | Format-List CompanyName,ProductName,OriginalFilename,FileVersion"`).toString());
console.log("OK -> " + OUT);
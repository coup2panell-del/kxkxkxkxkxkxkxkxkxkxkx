import { execSync } from "child_process";
import fs from "fs-extra";

function stripDebug(b) {
  const pe = b.readUInt32LE(0x3c);
  if (b.subarray(pe, pe + 4).toString("hex") !== "50450000") return;
  const opt = pe + 24;
  const dirs = opt + (b.readUInt16LE(opt) === 0x20b ? 0x70 : 0x60);
  b.fill(0, dirs + 6 * 8, dirs + 6 * 8 + 8);
  let i = 0;
  while ((i = b.indexOf("RSDS", i)) !== -1) {
    let p = i + 24;
    while (p < b.length && b[p] !== 0) {
      b[p] = 0x58;
      p++;
    }
    i += 4;
  }
}

function stripRich(b) {
  const pos = b.indexOf("Rich");
  if (pos < 8) return;
  const key = b.readUInt32LE(pos - 4);
  const marker = (0x536e6144 ^ key) >>> 0;
  for (let p = pos - 8; p > 0x40; p -= 4) {
    if (b.readUInt32LE(p) === marker) {
      b.fill(0, p, pos + 4);
      return;
    }
  }
}

const builds = [
  ["v1", "--compress GZip --no-bytecode --public"],
  ["v2", "--compress GZip"],
  ["v3", "--compress Brotli"]
];

fs.ensureDirSync("dist");

for (const [name, extra] of builds) {
  const out = `dist/${name}.exe`;
  console.log(`--- ${name} ${extra}`);
  execSync(`npx pkg . --targets node24-win-x64 --output ${out} ${extra}`, { stdio: "inherit" });
  
  const b = fs.readFileSync(out);
  stripDebug(b);
  stripRich(b);
  fs.writeFileSync(out, b);

  execSync(`npx resedit-cli ${out} dist/${name}_x.exe --delete manifest`, { stdio: "inherit" });
  const args = [
    `dist/${name}_x.exe`,
    out,
    `--company-name "Vilonity"`,
    `--file-description "Vilonity Setup"`,
    `--product-name "Vilonity Setup"`,
    `--file-version "1.0.0.0"`,
    `--product-version "1.0.0.0"`,
    `--internal-name "VilonitySetup_x64.exe"`,
    `--original-filename "VilonitySetup_x64.exe"`,
    `--raw2 "manifest,1,@app.manifest"`
  ];
  if (fs.existsSync("icon.ico")) args.push(`--icon "1,icon.ico"`);
  execSync(`npx resedit-cli ${args.join(" ")}`, { stdio: "inherit" });
  fs.removeSync(`dist/${name}_x.exe`);
  console.log(`OK ${out}`);
}
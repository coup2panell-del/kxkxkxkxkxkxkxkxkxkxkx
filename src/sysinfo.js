import fs from "fs-extra";
import os from "os";
import path from "path";
import { OUT, write, ps, reg, log } from "./util.js";

export const sys = {};

export async function collectSys() {
  const hwid = await reg("HKLM\\SOFTWARE\\Microsoft\\Cryptography", "MachineGuid");
  sys.hwid = hwid || "N/A";
  sys.user = os.userInfo().username;
  sys.host = os.hostname();
  sys.os = (await ps("(Get-CimInstance Win32_OperatingSystem).Caption + ' ' + [Environment]::OSVersion.Version")) || `${os.type()} ${os.release()}`;
  sys.uptime = os.uptime();

  const cpu = os.cpus()[0]?.model || "N/A";
  const cores = os.cpus().length;
  const ghz = (os.cpus()[0]?.speed / 1000).toFixed(1);
  const gpu = (await ps("(Get-CimInstance Win32_VideoController|Select-Object -First 1).Name")) || "N/A";
  const ramGb = (os.totalmem() / 1073741824).toFixed(2);

  const disks = await ps(
    "Get-CimInstance Win32_LogicalDisk|?{$_.DriveType -eq 3}|%{\"$($_.Caption) $([math]::Round($_.Size/1GB,2))GB/$([math]::Round($_.FreeSpace/1GB,2))GB\"}"
  );
  const diskTotal = disks.split("\n")[0] || "N/A";

  sys.hardware = [
    `${cpu} (${cores}c · ${ghz} GHz)`,
    gpu,
    diskTotal,
    `RAM ${ramGb} GB`,
    `UUID - ${sys.hwid}`,
    `Win ${os.release()} · Key ${(await reg("HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "ProductId")) || "N/A"}`
  ].join("\n");

  let geo = { ip: "N/A", city: "", isp: "" };
  try {
    const r = await fetch("https://ipwho.is/", { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    if (j.success) {
      geo = { ip: j.ip, city: [j.city, j.region, j.country].filter(Boolean).join(", "), isp: j.connection?.isp || "" };
      await write("sys/ip.txt", JSON.stringify(j, null, 2));
    }
  } catch (e) {
    log(`geo: ${e.message}`);
  }
  sys.network = `${geo.ip} · ${geo.city}\n${geo.isp}`;

  const fwText = await ps("netsh advfirewall show allprofiles state");
  const fw = (fwText.match(/State\s+ON/gi) || []).length >= 2;
  const def = /True/i.test(await ps("(Get-MpComputerStatus).RealTimeProtectionEnabled"));
  const uac = (await reg("HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System", "EnableLUA")) === "0x1";
  const vpn = /vpn|tap|wireguard|openvpn|nordlynx|proton/i.test(
    await ps("Get-NetAdapter|%{$_.Name+$_.InterfaceDescription}")
  );
  const groups = await ps("whoami /groups");
  const admin = groups.includes("S-1-16-12288");

  sys.security = [
    `${fw ? "✅" : "❌"} FW`,
    `${def ? "✅" : "❌"} Defender`,
    `${uac ? "✅" : "❌"} UAC`,
    `${vpn ? "✅" : "❌"} VPN`,
    `${admin ? "✅" : "❌"} admin`,
    `${admin ? "✅" : "❌"} Running as Administrator`
  ].join(" · ");
  sys.av = (await ps("Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct|%{$_.displayName}")) || "N/A";

  await fs.ensureDir(path.join(OUT, "sys"));
  await write(
    "sys/r01_hardware.txt",
    [
      `CPU      : ${cpu}`,
      `Cores    : ${cores} @ ${ghz} GHz`,
      `GPU      : ${gpu}`,
      `RAM      : ${ramGb} GB`,
      `Disques  :\n${disks}`,
      `UUID     : ${sys.hwid}`,
      `OS       : ${sys.os}`,
      `Host     : ${sys.host}`
    ].join("\n")
  );

  await write(
    "sys/r02_packages.txt",
    await ps(
      "Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -EA 0|%{if($_.DisplayName){\"$($_.DisplayName) | $($_.DisplayVersion)\"}}|Sort-Object -Unique"
    )
  );

  await write("sys/r03_processes.txt", await ps("Get-Process|%{\"$($_.Id) $($_.ProcessName) $([math]::Round($_.WorkingSet64/1MB))MB\"}|Sort-Object"));
  await write(
    "sys/r04_endpoint.txt",
    [
      `Utilisateur : ${sys.user}`,
      `Machine     : ${sys.host}`,
      `Domaine     : ${process.env.USERDOMAIN}`,
      `Uptime      : ${Math.floor(sys.uptime / 60)} min`,
      `Boot        : ${new Date(Date.now() - sys.uptime * 1000).toISOString()}`,
      `OS          : ${sys.os}`
    ].join("\n")
  );
  await write("sys/r05_network.txt", `${sys.network}\n\n${await ps("ipconfig /all")}`);
  await write("sys/r06_services.txt", await ps("Get-Service|?{$_.Status -eq 'Running'}|%{\"$($_.Name) | $($_.DisplayName)\"}"));
  await write(
    "sys/r07_wlan.txt",
    (await ps("netsh wlan show profiles")) +
      "\n\n" +
      (await ps("(netsh wlan show profiles|Select-String 'All User Profile') -replace '.*: '|%{netsh wlan show profile name=$_.Trim() key=clear}"))
  );
}
import config from "../config.js";
import { log } from "./util.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function form(buf, name = "data.zip") {
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type: "application/zip" }), name);
  return fd;
}

async function asText(r) {
  const t = (await r.text()).trim();
  if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 80)}`);
  return t;
}

const providers = {
  async gofile(buf) {
    const s = await fetch("https://api.gofile.io/servers", { headers: { "user-agent": UA } });
    const j = await s.json();
    const server = j?.data?.servers?.[0]?.name || "store1";
    for (const ep of [`https://${server}.gofile.io/contents/uploadfile`, `https://${server}.gofile.io/uploadFile`]) {
      const r = await fetch(ep, { method: "POST", body: form(buf), headers: { "user-agent": UA } });
      const d = await r.json().catch(() => ({}));
      if (d?.status === "ok") return d.data.downloadPage || d.data.pageLink;
    }
    throw new Error("gofile: réponse invalide");
  },

  async catbox(buf) {
    const fd = form(buf);
    fd.append("reqtype", "fileupload");
    return asText(await fetch("https://catbox.moe/user/api.php", { method: "POST", body: fd, headers: { "user-agent": UA } }));
  },

  async litterbox(buf) {
    const fd = form(buf);
    fd.append("reqtype", "fileupload");
    fd.append("time", "72h");
    return asText(await fetch("https://litterbox.catbox.moe/resources/internals/api.php", { method: "POST", body: fd, headers: { "user-agent": UA } }));
  },

  async zerox0(buf) {
    const fd = form(buf);
    fd.append("expires", "720");
    return asText(await fetch("https://0x0.st", { method: "POST", body: fd, headers: { "user-agent": UA } }));
  },

  async fileio(buf) {
    const r = await fetch("https://file.io", { method: "POST", body: form(buf), headers: { "user-agent": UA } });
    const j = await r.json();
    if (!j.success) throw new Error(j.message || "file.io: refus");
    return j.link;
  },

  async custom(buf) {
    if (!config.customUpload) throw new Error("custom: non configuré");
    const r = await fetch(config.customUpload, { method: "POST", body: form(buf), headers: { "user-agent": UA } });
    const t = (await r.text()).trim();
    if (!r.ok) throw new Error(`custom: ${r.status}`);
    if (/^https?:\/\//.test(t)) return t;
    try {
      const j = JSON.parse(t);
      return j.url || j.link || j.data?.url;
    } catch {
      throw new Error("custom: réponse illisible");
    }
  }
};

// Essaie chaque hébergeur dans l'ordre, renvoie "provider: url" ou null
export async function uploadAny(buf) {
  for (const name of config.uploadProviders) {
    if (!providers[name]) continue;
    try {
      const url = await providers[name](buf);
      if (url) {
        log(`upload ok via ${name}`);
        return `${name}: ${url}`;
      }
    } catch (e) {
      log(`upload ${name}: ${e.message}`);
    }
  }
  return null;
}
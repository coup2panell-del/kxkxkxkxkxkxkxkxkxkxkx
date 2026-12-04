import koffi from "koffi";

const crypt32 = koffi.load("crypt32.dll");
const kernel32 = koffi.load("kernel32.dll");
const user32 = koffi.load("user32.dll");

const DATA_BLOB = koffi.struct("DATA_BLOB", { cbData: "uint32", pbData: "uint8_t *" });

const CryptUnprotectData = crypt32.func(
  "bool __stdcall CryptUnprotectData(DATA_BLOB *pDataIn, void **ppszDataDescr, DATA_BLOB *pOptionalEntropy, void *pvReserved, void *pPromptStruct, uint32 dwFlags, _Out_ DATA_BLOB *pDataOut)"
);
const LocalFree = kernel32.func("void * __stdcall LocalFree(void *hMem)");
const GetConsoleWindow = kernel32.func("intptr_t __stdcall GetConsoleWindow()");
const ShowWindow = user32.func("bool __stdcall ShowWindow(intptr_t hWnd, int nCmdShow)");

export const CRYPTPROTECT_LOCAL_MACHINE = 0x4;

export function dpapiDecrypt(buf, flags = 0) {
  const inBlob = { cbData: buf.length, pbData: buf };
  const outBlob = { cbData: 0, pbData: null };
  const ok = CryptUnprotectData(inBlob, null, null, null, null, flags, outBlob);
  if (!ok || !outBlob.cbData) throw new Error("CryptUnprotectData a échoué");
  const out = Buffer.from(koffi.decode(outBlob.pbData, "uint8_t", outBlob.cbData));
  LocalFree(outBlob.pbData);
  return out;
}

export function hideConsole() {
  try {
    const hwnd = GetConsoleWindow();
    if (hwnd) ShowWindow(hwnd, 0);
  } catch {}
}

const shell32 = koffi.load("shell32.dll");
const IsUserAnAdmin = shell32.func("bool __stdcall IsUserAnAdmin()");

export function isAdmin() {
  try {
    return IsUserAnAdmin();
  } catch {
    return false;
  }
}
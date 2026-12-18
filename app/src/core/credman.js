'use strict';
/* Claves de API en el Administrador de credenciales de Windows (fase 05).
   - Credencial genérica "HeavyDiag AI/<proveedor>", persistente para el usuario de Windows (CRED_PERSIST_LOCAL_MACHINE).
   - Sin módulos nativos ni compilador (D13): PowerShell llama a CredWriteW / CredReadW / CredDeleteW de advapi32.
   - La clave viaja SOLO por la entrada/salida estándar del proceso: nunca en la línea de comandos, el registro de
     auditoría, la base de datos ni los mensajes de error. */
const { spawn } = require('node:child_process');

const TARGET = provider => {
  if (!/^[a-z0-9_-]{1,40}$/.test(provider)) throw new Error('Proveedor no válido.');
  return `HeavyDiag AI/${provider}`;
};

const CSHARP = `
using System; using System.Runtime.InteropServices; using System.Text; using System.ComponentModel;
public static class HdCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL { public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref CREDENTIAL c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr p);
  public static void Write(string target, string secret) {
    byte[] b = Encoding.Unicode.GetBytes(secret);
    CREDENTIAL c = new CREDENTIAL(); c.Type = 1; c.TargetName = target; c.UserName = "HeavyDiag AI"; c.Persist = 2; c.CredentialBlobSize = b.Length;
    c.CredentialBlob = Marshal.AllocHGlobal(b.Length);
    try { Marshal.Copy(b, 0, c.CredentialBlob, b.Length); if (!CredWriteW(ref c, 0)) throw new Win32Exception(Marshal.GetLastWin32Error()); }
    finally { for (int i = 0; i < b.Length; i++) Marshal.WriteByte(c.CredentialBlob, i, 0); Marshal.FreeHGlobal(c.CredentialBlob); }
  }
  public static string Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) { int e = Marshal.GetLastWin32Error(); if (e == 1168) return null; throw new Win32Exception(e); }
    try { CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL)); return Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2); }
    finally { CredFree(p); }
  }
  public static bool Delete(string target) {
    if (CredDeleteW(target, 1, 0)) return true;
    int e = Marshal.GetLastWin32Error(); if (e == 1168) return false; throw new Win32Exception(e);
  }
}`;

/** Script de PowerShell para una operación. El destino es un nombre fijo validado; el secreto llega por stdin. */
function script(op, target) {
  const t = target.replace(/'/g, "''");
  const body = {
    set: `$s = [Console]::In.ReadToEnd(); [HdCred]::Write('${t}', $s); 'OK'`,
    get: `$v = [HdCred]::Read('${t}'); if ($v -eq $null) { 'NONE' } else { 'B64:' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($v)) }`,
    delete: `if ([HdCred]::Delete('${t}')) { 'OK' } else { 'NONE' }`
  }[op];
  return `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::InputEncoding = [Text.Encoding]::UTF8;
Add-Type -TypeDefinition @'
${CSHARP}
'@
${body}`;
}

function runPs(op, target, input = '') {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script(op, target), 'utf16le').toString('base64');
    const ps = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => { ps.kill(); reject(new Error('El Administrador de credenciales de Windows no respondió.')); }, 30000);
    ps.stdout.on('data', d => { out += d; });
    ps.stderr.on('data', d => { err += d; });
    ps.on('error', () => { clearTimeout(timer); reject(new Error('No se pudo abrir PowerShell para usar el Administrador de credenciales de Windows.')); });
    ps.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error('El Administrador de credenciales de Windows rechazó la operación.' + (err ? ' ' + err.split('\n')[0].slice(0, 160) : '')));
      resolve(out.trim().split(/\r?\n/).pop() || '');
    });
    ps.stdin.end(input, 'utf8');
  });
}

/** Almacén de secretos de Windows. Interfaz común: { available, kind, get, set, delete }. */
function windowsCredentialStore() {
  return {
    available: true,
    kind: 'Administrador de credenciales de Windows',
    async set(provider, secret) { await runPs('set', TARGET(provider), String(secret)); return true; },
    async get(provider) {
      const r = await runPs('get', TARGET(provider));
      return r.startsWith('B64:') ? Buffer.from(r.slice(4), 'base64').toString('utf8') : null;
    },
    async delete(provider) { return (await runPs('delete', TARGET(provider))) === 'OK'; }
  };
}

/** Fuera de Windows (modo navegador de desarrollo en Linux/macOS) no hay almacén seguro: no se guardan claves. */
function unavailableStore() {
  const no = async () => { throw new Error('Guardar claves requiere la app de escritorio en Windows (Administrador de credenciales).'); };
  return { available: false, kind: 'no disponible', set: no, get: async () => null, delete: async () => false };
}

/** Almacén en memoria SOLO para pruebas automáticas. */
function memoryStore() {
  const m = new Map();
  return { available: true, kind: 'memoria (pruebas)', async set(p, s) { m.set(p, String(s)); return true; }, async get(p) { return m.get(p) ?? null; }, async delete(p) { return m.delete(p); }, _map: m };
}

const defaultStore = () => process.platform === 'win32' ? windowsCredentialStore() : unavailableStore();

module.exports = { windowsCredentialStore, unavailableStore, memoryStore, defaultStore, script, TARGET };

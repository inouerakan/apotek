# DIAGNOSTIK: membandingkan cara mengisi dialog berkas Windows. CARA dari lingkungan.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class D {
  delegate bool V(IntPtr w, IntPtr d);
  [StructLayout(LayoutKind.Sequential)] struct GTI { public int cb, flags; public IntPtr active, focus, capture, menu, move, caret; public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool EnumWindows(V v, IntPtr d);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, V v, IntPtr d);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr w);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr w);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint t, ref GTI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder t, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, uint m, IntPtr a, StringBuilder t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, uint m, IntPtr a, string t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")] static extern IntPtr Send(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  static string C(IntPtr w) { var t = new StringBuilder(256); GetClassName(w, t, 256); return t.ToString(); }
  static string T(IntPtr w) { var t = new StringBuilder(1024); SendMessage(w, 0x000D, (IntPtr)1024, t); return t.ToString(); }
  static string N(IntPtr w) { return w == IntPtr.Zero ? "-" : C(w) + "#" + GetDlgCtrlID(w); }
  public static IntPtr dialog, field, button; public static List<string> Edits = new List<string>();
  public static bool Find() {
    EnumWindows((w, _) => {
      if (C(w) != "#32770" || !IsWindowVisible(w)) return true;
      field = button = IntPtr.Zero; dialog = w; Edits.Clear();
      EnumChildWindows(w, (c, __) => { int id = GetDlgCtrlID(c); string k = C(c);
        if (k == "Edit") Edits.Add(id + (IsWindowVisible(c) ? "" : "(tersembunyi)"));
        if (k == "Edit" && (id == 1148 || id == 1001)) field = c; if (k == "Button" && id == 1) button = c; return true; }, IntPtr.Zero);
      return field == IntPtr.Zero || button == IntPtr.Zero; }, IntPtr.Zero);
    return field != IntPtr.Zero && button != IntPtr.Zero;
  }
  public static bool Alive() { return IsWindow(dialog) && IsWindowVisible(dialog); }
  public static string Info() { uint pid; var g = new GTI(); g.cb = Marshal.SizeOf(typeof(GTI)); GetGUIThreadInfo(GetWindowThreadProcessId(dialog, out pid), ref g); IntPtr f = GetForegroundWindow();
    return "isi=[" + T(field) + "] tombol=" + T(button) + (IsWindowEnabled(button) ? "" : "(mati)") + " fokus=" + N(g.focus) + " aktif=" + N(g.active) + (g.active == dialog ? "(dialog)" : "") + " depan=" + N(f) + (f == dialog ? "(dialog)" : " " + T(f)); }
  public static void SetText(string p) { SendMessage(field, 0x000C, IntPtr.Zero, p); }
  public static void Select() { Send(field, 0x00B1, IntPtr.Zero, (IntPtr)(-1)); }
  public static void Replace(string p) { Select(); SendMessage(field, 0x00C2, (IntPtr)1, p); }
  public static void Type(string p) { Select(); foreach (char c in p) Send(field, 0x0102, (IntPtr)c, (IntPtr)1); }
  public static void Focus() { uint pid; uint t = GetWindowThreadProcessId(dialog, out pid), me = GetCurrentThreadId(); AttachThreadInput(me, t, true); SetForegroundWindow(dialog); SetFocus(field); AttachThreadInput(me, t, false); }
  public static void Click() { PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
  public static void Command() { PostMessage(dialog, 0x0111, (IntPtr)1, button); }
}
'@
$cara = $env:CARA; $jam = [Diagnostics.Stopwatch]::StartNew(); $akhir = ''
function Catat($x) { '{0,6} {1}' -f $jam.ElapsedMilliseconds, $x }
function Amati($ms) { $t = $jam.ElapsedMilliseconds; while ($jam.ElapsedMilliseconds - $t -lt $ms) { if (-not [D]::Alive()) { Catat 'dialog tertutup'; return }; $i = [D]::Info(); if ($i -ne $script:akhir) { Catat $i; $script:akhir = $i }; Start-Sleep -Milliseconds 40 } }
while (-not [D]::Find()) { if ($jam.Elapsed.TotalSeconds -gt 30) { throw 'dialog tidak muncul' }; Start-Sleep -Milliseconds 40 }
Catat "cara=$cara ketemu, Edit: $([D]::Edits -join ', ')"
Amati $(if ($cara -eq 'tunggu') { 6000 } else { 1000 })
switch ($cara) { 'ganti' { [D]::Replace($Path) } 'ketik' { [D]::Type($Path) } 'fokus' { [D]::Focus(); [D]::SetText($Path) } default { [D]::SetText($Path) } }
Catat 'diisi'; Amati 1000
if ($cara -eq 'perintah') { [D]::Command() } else { [D]::Click() }
Catat 'ditekan'; Amati 4000

# Mengisi letak berkas di dialog Buka atau Simpan milik Windows, lalu menekan tombol utamanya. Dialognya dikenali dari
# nomor kolom nama berkasnya: 1148 di dialog Buka, 1001 di dialog Simpan.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class FileDialogs {
  delegate bool Visit(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr size, StringBuilder text);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr undo, string text);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr start, IntPtr end);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

  static string ClassOf(IntPtr window) { var text = new StringBuilder(256); GetClassName(window, text, 256); return text.ToString(); }
  static string TextOf(IntPtr window) { var text = new StringBuilder(1024); SendMessage(window, 0x000D, (IntPtr)1024, text); return text.ToString(); } // WM_GETTEXT

  /// Jendela yang sedang tampil, untuk pesan galat.
  public static List<string> Visible() {
    var found = new List<string>();
    EnumWindows((window, _) => {
      if (IsWindowVisible(window)) found.Add(ClassOf(window) + " \"" + TextOf(window) + "\"");
      return true;
    }, IntPtr.Zero);
    return found;
  }

  /// Dipanggil berulang: mengisi dulu, lalu menekan tombolnya bila isiannya masih ada. Isinya ditempel di atas teks yang
  /// diblok, seperti Ctrl+V. Teks dari WM_SETTEXT ikut tampil, tetapi Windows Server tetap menyimpan dengan nama bawaannya.
  public static bool Fill(string path) {
    IntPtr field = IntPtr.Zero, button = IntPtr.Zero;
    EnumWindows((window, _) => {
      if (ClassOf(window) != "#32770" || !IsWindowVisible(window)) return true;
      field = button = IntPtr.Zero;
      EnumChildWindows(window, (child, __) => {
        int id = GetDlgCtrlID(child);
        if (ClassOf(child) == "Edit" && (id == 1148 || id == 1001)) field = child;
        if (ClassOf(child) == "Button" && id == 1) button = child;
        return true;
      }, IntPtr.Zero);
      return field == IntPtr.Zero || button == IntPtr.Zero;
    }, IntPtr.Zero);
    if (field == IntPtr.Zero || button == IntPtr.Zero) return false;
    if (TextOf(field) == path) return PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero); // BM_CLICK
    SendMessage(field, 0x00B1, IntPtr.Zero, (IntPtr)(-1)); // EM_SETSEL
    SendMessage(field, 0x00C2, (IntPtr)1, path); // EM_REPLACESEL
    return false;
  }
}
'@
$until = (Get-Date).AddSeconds(30)
while (-not [FileDialogs]::Fill($Path)) {
  if ((Get-Date) -gt $until) { throw "Dialog berkas Windows tidak muncul. Jendela yang tampil: $([FileDialogs]::Visible() -join ', ')" }
  Start-Sleep -Seconds 1
}

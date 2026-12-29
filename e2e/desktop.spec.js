import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { WEB_ORIGIN } from "./settings.js";
import { connectWebView, expect, orderInApp, sellInApp, test } from "./support.js";

/**
 * Menguji aplikasi Windows yang sudah dibangun, bukan halaman web. Bangun dulu untuk API tes (langkahnya di
 * README.md), lalu isi DESKTOP_APP dengan letak .exe-nya. WebView2 dikendalikan lewat protokol debug.
 */
const APP = process.env.DESKTOP_APP;
const PORT = 9333;

async function launch(profile) {
  const app = spawn(APP, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    },
  });
  const { page, closed } = await connectWebView(PORT);
  return { page, close: async () => { app.kill(); await closed; } };
}

/** Mengisi nama berkas di dialog Buka (1148) atau Simpan (1001) milik Windows, lalu menekan tombol utamanya. */
const FILL_DIALOG = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [Windows.Automation.AutomationElement]
function Find($parent, $id, $type) {
  $condition = New-Object Windows.Automation.AndCondition(
    (New-Object Windows.Automation.PropertyCondition($A::AutomationIdProperty, $id)),
    (New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty, $type)))
  $parent.FindFirst('Descendants', $condition)
}
$isDialog = New-Object Windows.Automation.PropertyCondition($A::ClassNameProperty, '#32770')
$until = (Get-Date).AddSeconds(30)
do {
  Start-Sleep -Milliseconds 300
  $field = $null
  $window = $A::RootElement.FindFirst('Descendants', $isDialog)
  if ($window) { $field = '1148', '1001' | ForEach-Object { Find $window $_ ([Windows.Automation.ControlType]::Edit) } | Select-Object -First 1 }
} until ($field -or (Get-Date) -gt $until)
if (-not $field) { throw 'Dialog berkas Windows tidak muncul.' }
$field.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($env:FILE_PATH)
(Find $window '1' ([Windows.Automation.ControlType]::Button)).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()`;

const fillDialog = (path) =>
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", FILL_DIALOG], { env: { ...process.env, FILE_PATH: path } });

const windowsFiles = {
  async pick(name, content, open) {
    const path = test.info().outputPath(name);
    writeFileSync(path, content);
    await open();
    fillDialog(path);
  },
  async save(name, open) {
    const path = test.info().outputPath(name);
    await open();
    fillDialog(path);
    await expect(() => expect(readFileSync(path, "latin1")).toMatch(/%%EOF\s*$/)).toPass({ timeout: 30_000 });
    return readFileSync(path);
  },
};

test("aplikasi Windows: masuk, berjualan, tetap masuk setelah dibuka ulang, keluar, lalu surat pesanan dengan lampirannya", async ({ api }) => {
  test.skip(!APP, "DESKTOP_APP belum diisi.");
  test.setTimeout(150_000);
  const profile = test.info().outputPath("webview2");
  let app = await launch(profile);
  try {
    await sellInApp(app.page);
    expect(await app.page.context().cookies()).toEqual([]);

    // Aplikasi tidak bisa menghubungi server selain API-nya.
    const blocked = await app.page.evaluate(
      (url) =>
        new Promise((resolve) => {
          document.addEventListener("securitypolicyviolation", (event) => resolve(event.effectiveDirective), { once: true });
          fetch(url).then(() => resolve("terhubung"), () => undefined);
        }),
      WEB_ORIGIN
    );
    expect(blocked).toBe("connect-src");

    await app.close();
    app = await launch(profile);
    await expect(app.page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();

    await app.page.getByRole("button", { name: /menu akun/ }).click();
    await app.page.getByRole("menuitem", { name: "Keluar" }).click();
    await expect(app.page.getByLabel("Username")).toBeVisible();
    await app.close();
    app = await launch(profile);
    await expect(app.page.getByLabel("Username")).toBeVisible();

    await orderInApp(app.page, api, windowsFiles);
  } finally {
    await app.close();
  }
});

# Aturan Windows Firewall untuk UAT di Wi-Fi sendiri. Jalankan lewat `npm run uat -- firewall`.
# node.exe biasanya sudah diizinkan menerima sambungan dari mana saja. Di Windows, aturan tolak menang atas aturan izin,
# jadi port UAT hanya bisa dicapai dari Wi-Fi ini walau izin node.exe tetap ada.
param([string]$NamaIzin, [string]$Jaringan, [string]$Luar, [switch]$Hapus)
$ErrorActionPreference = 'Stop'

$saya = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $saya.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $isi = if ($Hapus) { '-Hapus' } else { "-NamaIzin `"$NamaIzin`" -Jaringan $Jaringan -Luar $Luar" }
  $proses = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" $isi"
  exit $proses.ExitCode
}

$grup = 'Apotek UAT'
Get-NetFirewallRule -Group $grup -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if (-not $Hapus) {
  $port = @{ Group = $grup; Direction = 'Inbound'; Protocol = 'TCP'; LocalPort = 8080, 8081 }
  New-NetFirewallRule @port -DisplayName $NamaIzin -Action Allow -RemoteAddress $Jaringan | Out-Null
  New-NetFirewallRule @port -DisplayName 'Apotek UAT: tolak alamat lain' -Action Block -RemoteAddress ($Luar -split ',') | Out-Null
}

package com.rakkun.apotek

import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import kotlin.math.roundToInt

private var processUsed = false

/**
 * Satu detik setelah aplikasi digeser dari daftar, Android menghentikan semua prosesnya, termasuk proses baru yang belum
 * selesai dimulai, dan yang itu tidak dibukanya lagi. Proses lama ditahan melewati detik itu supaya penggantinya selamat.
 */
private fun endProcess() {
  SystemClock.sleep(1_200)
  Process.killProcess(Process.myPid())
}

class MainActivity : TauriActivity() {
  private var page: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    // Dibuka lagi sebelum jendela lamanya selesai ditutup: pindah ke proses baru tanpa memuat halaman. Halaman yang
    // sempat berjalan di proses lama bisa menukar token sesi lalu mati sebelum menyimpannya, dan pengguna harus masuk lagi.
    if (processUsed && savedInstanceState == null) endProcess()
    processUsed = true

    // Kembali di halaman pertama menyembunyikan aplikasi, supaya isian yang belum disimpan masih ada saat dibuka lagi.
    // Didaftarkan paling awal supaya kembali ke halaman sebelumnya tetap didahulukan.
    onBackPressedDispatcher.addCallback(this) { moveTaskToBack(true) }

    // Ikon status bar selalu gelap karena latar aplikasi selalu terang.
    val lightBar = SystemBarStyle.light(Color.TRANSPARENT, Color.argb(0x80, 0x1b, 0x1b, 0x1b))
    enableEdgeToEdge(lightBar, lightBar)
    super.onCreate(savedInstanceState)

    // Sejak Android 15 aplikasi selalu digambar sampai tepi layar. Jarak ini menjaga header, navigasi, dan isian
    // yang sedang diketik tidak tertutup status bar, bilah gestur, atau keyboard.
    ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(android.R.id.content)) { view, insets ->
      val covered = insets.getInsets(Type.systemBars() or Type.displayCutout() or Type.ime())
      view.setPadding(covered.left, covered.top, covered.right, covered.bottom)
      WindowInsetsCompat.CONSUMED
    }

    // Mulai Android 17, sambungan ke alamat Wi-Fi ditahan sampai izin ini diberikan. Hanya APK UAT yang memakai server
    // di jaringan lokal; aplikasi resmi memakai server HTTPS publik dan tidak memintanya.
    if (BuildConfig.APPLICATION_ID.endsWith(".uat") && Build.VERSION.SDK_INT >= 37) {
      requestPermissions(arrayOf("android.permission.ACCESS_LOCAL_NETWORK"), 0)
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    page = webView
  }

  /** WebView membaca ukuran huruf Android hanya saat dibuat. */
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    page?.settings?.textZoom = (newConfig.fontScale * 100).roundToInt()
  }

  /**
   * Jendela ditutup, misalnya digeser dari daftar aplikasi: prosesnya diakhiri di sini. Tauri mengakhirinya selagi utas
   * lain masih berjalan, jadi ia crash beberapa detik kemudian dan menutup aplikasi yang sudah dibuka lagi.
   *
   * Jendela dibuat ulang: halaman lama tetap berjalan sementara jawaban brankas untuknya dikirim ke halaman baru.
   * Kunci penukaran token yang sedang dipegangnya lalu tidak pernah lepas, dan halaman baru ikut macet.
   */
  override fun onDestroy() {
    if (!isChangingConfigurations) endProcess()
    super.onDestroy()
    page?.destroy()
  }
}

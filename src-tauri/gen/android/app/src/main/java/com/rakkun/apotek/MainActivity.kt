package com.rakkun.apotek

import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Kembali di halaman pertama menyembunyikan aplikasi. Bila layarnya ditutup, prosesnya ikut berakhir beberapa
    // detik kemudian, dan aplikasi yang sudah telanjur dibuka lagi ikut tertutup. Didaftarkan paling awal supaya
    // kembali ke halaman sebelumnya tetap didahulukan.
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
}

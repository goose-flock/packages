// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.flocklink

import android.content.pm.PackageManager
import android.os.Build
import java.security.MessageDigest

/** Who a Binder caller is: the packages of its uid and the SHA-256 of a package's signing certificate. Decides nothing. */
internal object Certs {
  /** The packages that share `uid`; empty when the uid is unknown. */
  fun packagesForUid(pm: PackageManager, uid: Int): List<String> = pm.getPackagesForUid(uid)?.toList() ?: emptyList()

  /** SHA-256 of the one current signing certificate, lowercase hex; null when the package is unknown or invisible, has several signers, or none. */
  fun sha256(pm: PackageManager, packageName: String): String? {
    try {
      val bytes: ByteArray? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          val signers = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
          if (signers == null || signers.size != 1) null else signers[0].toByteArray()
        } else {
          @Suppress("DEPRECATION")
          val signers = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
          if (signers == null || signers.size != 1) null else signers[0].toByteArray()
        }
      if (bytes == null) return null
      return MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    } catch (e: Exception) {
      return null
    }
  }
}

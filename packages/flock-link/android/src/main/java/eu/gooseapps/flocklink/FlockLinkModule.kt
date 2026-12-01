// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.flocklink

import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS side of @goose/flock-link: `send` (every app that lists `sendTo`), `peekInbox`, `ack` and `onFlockEvent` (apps that
 * receive, see FlockLinkProvider), `isInstalled`. The module decides nothing about what a received event means, but it does
 * decide who it sends to: only an app that owns the authority and the permission and is signed by the same key as this app
 * or by a certificate the plugin's `sendTo` lists for it (see `trustedTarget`).
 */
class FlockLinkModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** The callback registered with the store; kept so `OnDestroy` clears only its own. */
  private val onStored: () -> Unit = {
    sendEvent("onFlockEvent", emptyMap<String, Any?>())
  }

  override fun definition() = ModuleDefinition {
    Name("FlockLink")
    Events("onFlockEvent")

    OnCreate { FlockLinkStore.setListener(onStored) }
    OnDestroy { FlockLinkStore.clearListener(onStored) }

    /** Everything stored, oldest first. Removes nothing; adds 1 to each entry's `peeks`. */
    Function("peekInbox") { FlockLinkStore.peek(context) }

    /** Removes the entries with these ids (unknown ids are ignored); returns how many were removed. */
    Function("ack") { ids: List<String> -> FlockLinkStore.ack(context, ids.toSet()) }

    Function("isInstalled") { packageName: String -> isInstalled(packageName) }

    /** `delivered`, `not_installed` or `rejected`. Runs off the main thread (AsyncFunction). Never throws. */
    AsyncFunction("send") { packageName: String, eventJson: String -> send(packageName, eventJson) }
  }

  private fun isInstalled(packageName: String): Boolean =
    try {
      context.packageManager.getPackageInfo(packageName, 0)
      true
    } catch (e: PackageManager.NameNotFoundException) {
      false
    } catch (e: Exception) {
      false
    }

  private fun send(packageName: String, eventJson: String): String =
    try {
      deliver(packageName, eventJson)
    } catch (e: SecurityException) {
      REJECTED // the permission was not granted to this app
    } catch (e: IllegalArgumentException) {
      NOT_INSTALLED // "Unknown URL": the provider disappeared
    } catch (e: Exception) {
      REJECTED
    }

  private fun deliver(packageName: String, eventJson: String): String {
    if (eventJson.toByteArray(Charsets.UTF_8).size > FlockLinkStore.MAX_EVENT_BYTES) return REJECTED
    val authority = "$packageName.flocklink"
    // The provider must belong to the package we mean: nobody else's provider gets the event, and an app without a
    // provider (an older build, or one that does not receive) is "not installed" for this purpose.
    val provider = context.packageManager.resolveContentProvider(authority, 0) ?: return NOT_INSTALLED
    if (provider.packageName != packageName) return REJECTED
    if (!trustedTarget(packageName)) return REJECTED
    val extras = Bundle().apply { putString(FlockLinkProvider.EXTRA_EVENT, eventJson) }
    val out = context.contentResolver.call(Uri.parse("content://$authority"), FlockLinkProvider.METHOD_EVENT, null, extras)
    return if (out?.getString(FlockLinkProvider.KEY_RESULT) == FlockLinkProvider.RESULT_STORED) DELIVERED else REJECTED
  }

  /**
   * Whether `target` may receive an event: it defines `<target>.permission.FLOCK_LINK` itself, has exactly one signing
   * certificate (several signers count as none, like the provider's check), and that certificate is this app's own
   * (`checkSignatures`: every flock app shares one key today) or in the `sendTo` `knownCerts` for `target`. Without this an
   * impostor named like the target would define the permission, be granted it, and receive the event.
   */
  private fun trustedTarget(target: String): Boolean {
    val pm = context.packageManager
    try {
      if (pm.getPermissionInfo("$target.permission.FLOCK_LINK", 0).packageName != target) return false
    } catch (e: PackageManager.NameNotFoundException) {
      return false
    }
    val cert = Certs.sha256(pm, target) ?: return false
    if (pm.checkSignatures(context.packageName, target) == PackageManager.SIGNATURE_MATCH) return true
    return cert in knownCertsFor(target)
  }

  /** The certificates the plugin listed for `target` in `sendTo` (application meta-data `sendCerts`: "pkg=cert,cert;pkg2=cert"); none when absent. */
  private fun knownCertsFor(target: String): Set<String> {
    val pm = context.packageManager
    val info =
      if (Build.VERSION.SDK_INT >= 33) pm.getApplicationInfo(context.packageName, PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
      else @Suppress("DEPRECATION") pm.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    val raw = info.metaData?.getString(META_SEND_CERTS) ?: return emptySet()
    for (part in raw.split(';')) {
      val eq = part.indexOf('=')
      if (eq <= 0 || part.substring(0, eq).trim() != target) continue
      return part.substring(eq + 1).split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()
    }
    return emptySet()
  }

  private companion object {
    const val META_SEND_CERTS = "eu.gooseapps.flocklink.sendCerts"
    const val DELIVERED = "delivered"
    const val NOT_INSTALLED = "not_installed"
    const val REJECTED = "rejected"
  }
}

// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.flocklink

import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.Bundle

/**
 * The receiving end of a flock event: `content://<applicationId>.flocklink`, exported, guarded by the app's own permission
 * `<applicationId>.permission.FLOCK_LINK` (both written by the config plugin, option `receive`). Its only method is
 * `call("event", null, extras { event })`.
 *
 * `call()` is not covered by the system's provider permission checks, so it checks itself, in this order, and a failed step
 * answers `{ result: "refused" }` without storing anything:
 *   1. the calling uid has exactly one package and the plugin's `acceptFrom` list names it;
 *   2. the caller holds the permission (`checkCallingPermission`);
 *   3. the SHA-256 of that package's single signing certificate (null when it has several signers);
 *   4. only now the extras are read: no referrer is named in them (a caller never gets to say who it is);
 *   5. the event is a non-empty string of at most 64 KB and the queue holds fewer than 100 entries.
 * Then it appends `{ id, event, sender, cert, at, peeks }` to the file queue and tells JS if it runs. The entry stays there
 * until the app acks its id. It decides nothing about trust: the app's JS drains the queue and checks the package and the
 * certificate itself (`@goose/flock-link/inbox`). The provider must stay in the app's main process (no `android:process`): the
 * store's lock is in-process and is shared with the module's peek and ack.
 *
 * Only a file is written: the provider starts no React Native, so a closed app costs a process start and a file append.
 */
class FlockLinkProvider : ContentProvider() {
  override fun onCreate(): Boolean = true

  override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
    if (method != METHOD_EVENT) return refused()
    return try {
      handle(extras)
    } catch (e: Throwable) {
      // A bundle that cannot be read (an unknown Parcelable class from the caller) is a refusal, never a crash.
      refused()
    }
  }

  private fun handle(extras: Bundle?): Bundle {
    val ctx = context ?: return refused()
    if (extras == null) return refused()

    // 1. Exactly one package for the calling uid, and it is on the list.
    val pm = ctx.packageManager
    val packages = Certs.packagesForUid(pm, Binder.getCallingUid())
    if (packages.size != 1) return refused()
    val sender = packages[0]
    if (sender !in acceptFrom(ctx)) return refused()

    // 2. The permission (signature, or a known signer once the plugin lists certificates).
    if (ctx.checkCallingPermission(permissionName(ctx)) != PackageManager.PERMISSION_GRANTED) return refused()

    // 3. The certificate. Null (several signers, or unreadable) is stored as null: JS refuses it as "no certificate".
    val cert = Certs.sha256(pm, sender)

    // 4. Only an identified, permitted caller gets its Bundle touched. A call that names its own referrer is refused:
    // the sender is only ever what Binder says.
    if (extras.containsKey(Intent.EXTRA_REFERRER) || extras.containsKey(Intent.EXTRA_REFERRER_NAME)) return refused()

    // 5. Size and room.
    val event = extras.getString(EXTRA_EVENT) ?: return refused()
    if (event.isEmpty() || event.toByteArray(Charsets.UTF_8).size > FlockLinkStore.MAX_EVENT_BYTES) return refused()
    if (!FlockLinkStore.append(ctx, event, sender, cert, System.currentTimeMillis())) return refused()

    FlockLinkStore.notifyStored()
    return Bundle().apply { putString(KEY_RESULT, RESULT_STORED) }
  }

  private fun refused(): Bundle = Bundle().apply { putString(KEY_RESULT, RESULT_REFUSED) }

  private fun permissionName(context: Context): String = "${context.packageName}.permission.FLOCK_LINK"

  /** The packages the config plugin listed in `acceptFrom` (provider meta-data). Missing or empty list: nobody. */
  private fun acceptFrom(context: Context): Set<String> {
    val component = ComponentName(context, FlockLinkProvider::class.java)
    val pm = context.packageManager
    val info =
      if (Build.VERSION.SDK_INT >= 33) pm.getProviderInfo(component, PackageManager.ComponentInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
      else @Suppress("DEPRECATION") pm.getProviderInfo(component, PackageManager.GET_META_DATA)
    val list = info.metaData?.getString(META_ACCEPT_FROM) ?: return emptySet()
    return list.split(',').map { it.trim() }.filter { it.isNotEmpty() }.toSet()
  }

  // Everything else refuses: there is nothing to read, insert, update or delete here.
  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0

  internal companion object {
    const val METHOD_EVENT = "event"
    const val EXTRA_EVENT = "event"
    const val KEY_RESULT = "result"
    const val RESULT_STORED = "stored"
    const val RESULT_REFUSED = "refused"
    const val META_ACCEPT_FROM = "eu.gooseapps.flocklink.acceptFrom"
  }
}

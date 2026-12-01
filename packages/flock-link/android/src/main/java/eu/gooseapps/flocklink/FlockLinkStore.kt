// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.flocklink

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.util.concurrent.atomic.AtomicReference

/**
 * The file queue behind the provider: `noBackupFilesDir/flock-link/inbox.jsonl`, one JSON object per line
 * `{ event, sender, cert, at }`. The provider appends (from a Binder thread) and the module drains (`takeInbox`) in the same
 * process, so every access takes one lock. A write goes to a temp file that is renamed over the queue, so a reader never sees
 * half a line. Nothing here decides trust.
 */
internal object FlockLinkStore {
  const val MAX_EVENT_BYTES = 64 * 1024
  const val MAX_ENTRIES = 100

  private val lock = Any()
  private val listener = AtomicReference<(() -> Unit)?>(null)

  private fun file(context: Context): File = File(File(context.noBackupFilesDir, "flock-link"), "inbox.jsonl")

  /** Valid lines only; a damaged line is dropped rather than blocking the queue. */
  private fun read(file: File): List<JSONObject> {
    if (!file.exists()) return emptyList()
    return file.readLines(Charsets.UTF_8).mapNotNull { line ->
      if (line.isBlank()) null else try { JSONObject(line) } catch (e: Exception) { null }
    }
  }

  /** Appends one entry. False when the queue already holds MAX_ENTRIES (nothing is written). */
  fun append(context: Context, event: String, sender: String?, cert: String?, at: Long): Boolean {
    synchronized(lock) {
      val target = file(context)
      val dir = target.parentFile ?: return false
      if (!dir.exists() && !dir.mkdirs()) return false
      val existing = read(target)
      if (existing.size >= MAX_ENTRIES) return false
      val entry = JSONObject()
        .put("event", event)
        .put("sender", sender ?: JSONObject.NULL)
        .put("cert", cert ?: JSONObject.NULL)
        .put("at", at)
      val tmp = File(dir, "inbox.jsonl.tmp")
      tmp.writeText((existing + entry).joinToString("") { it.toString() + "\n" }, Charsets.UTF_8)
      if (!tmp.renameTo(target)) {
        tmp.delete()
        return false
      }
    }
    return true
  }

  /** Everything stored, oldest first; empties the queue. */
  fun take(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val target = file(context)
      val entries = read(target)
      if (target.exists() && !target.delete()) target.writeText("", Charsets.UTF_8)
      return entries.map { o ->
        mapOf(
          "event" to o.optString("event", ""),
          "sender" to if (o.isNull("sender")) null else o.optString("sender"),
          "cert" to if (o.isNull("cert")) null else o.optString("cert"),
          "at" to o.optLong("at", 0L),
        )
      }
    }
  }

  /** The module registers a callback while JS runs; the provider calls `notifyStored` after each stored event. */
  fun setListener(callback: (() -> Unit)?) {
    listener.set(callback)
  }

  /** Clears the callback only if it is still `callback` (a reloaded module may have registered a newer one). */
  fun clearListener(callback: () -> Unit) {
    listener.compareAndSet(callback, null)
  }

  fun notifyStored() {
    try {
      listener.get()?.invoke()
    } catch (e: Exception) {
      // JS not ready or already gone: the next takeInbox() finds the entry anyway.
    }
  }
}

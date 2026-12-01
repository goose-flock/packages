// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.flocklink

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference

/**
 * The file queue behind the provider: `noBackupFilesDir/flock-link/inbox.jsonl`, one JSON object per line
 * `{ id, event, sender, cert, at, peeks }`. The provider appends (from a Binder thread) and the module peeks and acks in the
 * same process, so every access takes one lock; that is why the provider must stay in the app's main process. An entry stays
 * in the file until the app acks its id, so a process kill between "store the effect" and "ack" delivers it again and loses
 * nothing. `peeks` counts how often an entry was handed to JS as the oldest one, written before JS sees it, so an entry that crashes the app
 * every time can be ended by the JS side. Every write goes to a temp file that is synced and then renamed over the queue: a
 * reader, a crash or a power cut leaves either the old file or the new one, never half a line. Nothing here decides trust.
 */
internal object FlockLinkStore {
  const val MAX_EVENT_BYTES = 64 * 1024
  const val MAX_ENTRIES = 100

  private val lock = Any()
  private val listener = AtomicReference<(() -> Unit)?>(null)

  private fun file(context: Context): File = File(File(context.noBackupFilesDir, "flock-link"), "inbox.jsonl")

  /**
   * Valid lines only; a damaged line is dropped rather than blocking the queue. A line from 0.1.x has no `id`: it gets
   * `legacy-` plus the first 16 hex chars of the SHA-256 of its text (the same line always gives the same id), and `peeks` 0.
   * The id is written back with the next rewrite.
   */
  private fun read(file: File): List<JSONObject> {
    if (!file.exists()) return emptyList()
    return file.readLines(Charsets.UTF_8).mapNotNull { line ->
      if (line.isBlank()) return@mapNotNull null
      try {
        val o = JSONObject(line)
        if (!o.has("id") || o.optString("id", "").isEmpty()) o.put("id", "legacy-" + sha256Hex(line).substring(0, 16))
        if (!o.has("peeks")) o.put("peeks", 0)
        o
      } catch (e: Exception) {
        null
      }
    }
  }

  private fun sha256Hex(text: String): String =
    MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

  /**
   * The one writer: the whole queue goes to a temp file, is synced to disk, then renamed over `target`. A power cut leaves
   * either the old file or the new one. An empty list deletes the queue. False when anything failed (the old file stays).
   */
  private fun writeAll(target: File, entries: List<JSONObject>): Boolean {
    if (entries.isEmpty()) return !target.exists() || target.delete()
    val dir = target.parentFile ?: return false
    if (!dir.exists() && !dir.mkdirs()) return false
    val tmp = File(dir, "inbox.jsonl.tmp")
    try {
      FileOutputStream(tmp).use { out ->
        out.write(entries.joinToString("") { it.toString() + "\n" }.toByteArray(Charsets.UTF_8))
        out.flush()
        out.fd.sync()
      }
    } catch (e: Exception) {
      tmp.delete()
      return false
    }
    if (!tmp.renameTo(target)) {
      tmp.delete()
      return false
    }
    return true
  }

  /** Appends one entry with a fresh id and `peeks` 0. False when the queue already holds MAX_ENTRIES (nothing is written). */
  fun append(context: Context, event: String, sender: String?, cert: String?, at: Long): Boolean {
    synchronized(lock) {
      val target = file(context)
      val existing = read(target)
      if (existing.size >= MAX_ENTRIES) return false
      val entry = JSONObject()
        .put("id", UUID.randomUUID().toString())
        .put("event", event)
        .put("sender", sender ?: JSONObject.NULL)
        .put("cert", cert ?: JSONObject.NULL)
        .put("at", at)
        .put("peeks", 0)
      return writeAll(target, existing + entry)
    }
  }

  /**
   * Everything stored, oldest first. Removes nothing; adds 1 to the `peeks` of the first (oldest) entry only and writes that back
   * before returning, so the count survives a kill while JS handles it. The JS drain stops at the first entry that has to stay, so
   * only the head can be the one that crashes the app: `peeks` counts time at the head, not time in the queue. If the write fails the entries are still returned (a lost
   * delivery is worse than a lost count).
   */
  fun peek(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val target = file(context)
      val entries = read(target)
      if (entries.isEmpty()) return emptyList()
      entries[0].put("peeks", entries[0].optInt("peeks", 0) + 1)
      writeAll(target, entries)
      return entries.map { o ->
        mapOf(
          "id" to o.optString("id"),
          "event" to o.optString("event", ""),
          "sender" to if (o.isNull("sender")) null else o.optString("sender"),
          "cert" to if (o.isNull("cert")) null else o.optString("cert"),
          "at" to o.optLong("at", 0L),
          "peeks" to o.optInt("peeks", 0),
        )
      }
    }
  }

  /** Removes the entries with these ids (unknown ids are ignored) and returns how many were removed. */
  fun ack(context: Context, ids: Set<String>): Int {
    if (ids.isEmpty()) return 0
    synchronized(lock) {
      val target = file(context)
      val entries = read(target)
      val kept = entries.filter { it.optString("id") !in ids }
      val removed = entries.size - kept.size
      if (removed == 0) return 0
      // If the write fails the old file stays, so nothing was removed.
      return if (writeAll(target, kept)) removed else 0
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
      // JS not ready or already gone: the next peekInbox() finds the entry anyway.
    }
  }
}

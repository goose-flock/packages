// SPDX-License-Identifier: Apache-2.0

package eu.gooseapps.appicons

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Switches the launcher icon set. Every set is an `<activity-alias>` (written by the config plugin) that targets
 * MainActivity, carries the LAUNCHER intent filter and a `eu.gooseapps.app_icon` meta-data with the set id. Exactly one
 * alias is enabled. Aliases are found through that meta-data, so no names are hard-coded here.
 */
class GooseAppIconsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private data class Alias(val id: String, val component: ComponentName, val manifestEnabled: Boolean)

  override fun definition() = ModuleDefinition {
    Name("GooseAppIcons")

    /** The id of the enabled set, or an empty string when the build has no aliases. */
    Function("getIcon") { currentIcon() }

    /** Enables the alias of `id` and disables the others, without killing the app. */
    AsyncFunction("setIcon") { id: String -> setIcon(id) }
  }

  private fun aliases(): List<Alias> {
    val pm = context.packageManager
    val pkg = context.packageName
    val flags = PackageManager.GET_ACTIVITIES or PackageManager.GET_META_DATA or PackageManager.MATCH_DISABLED_COMPONENTS
    val info =
      if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(flags.toLong()))
      else @Suppress("DEPRECATION") pm.getPackageInfo(pkg, flags)
    return (info.activities ?: emptyArray()).mapNotNull { a ->
      val id = a.metaData?.getString(META_KEY) ?: return@mapNotNull null
      Alias(id, ComponentName(pkg, a.name), a.enabled)
    }
  }

  private fun isEnabled(alias: Alias): Boolean =
    when (context.packageManager.getComponentEnabledSetting(alias.component)) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DISABLED -> false
      else -> alias.manifestEnabled
    }

  private fun currentIcon(): String = aliases().firstOrNull { isEnabled(it) }?.id ?: ""

  private fun setIcon(id: String) {
    val all = aliases()
    val target = all.firstOrNull { it.id == id } ?: throw UnknownIconException(id)
    val pm = context.packageManager
    // Enable the new one first, so there is never a moment without a launcher entry.
    pm.setComponentEnabledSetting(target.component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
    for (other in all) {
      if (other.id == id) continue
      pm.setComponentEnabledSetting(other.component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
    }
  }

  private class UnknownIconException(id: String) : CodedException("ERR_UNKNOWN_ICON", "No icon set called '$id' in this build", null)

  companion object {
    private const val META_KEY = "eu.gooseapps.app_icon"
  }
}

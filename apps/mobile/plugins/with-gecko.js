// Expo config plugin: builds the Android app with GeckoView, Firefox's engine
// (modules/bit-shields), which asks for newer build tools than React Native has.
const { withGradleProperties, withMainApplication, withProjectBuildGradle } = require('expo/config-plugins')

// GeckoView is built with newer Kotlin and Android tools than React Native's.
// The app compiles against its own versions and ships with GeckoView's.
const GRADLE = `
// with-gecko
allprojects {
  repositories { maven { url 'https://maven.mozilla.org/maven2/' } }
  tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
    compilerOptions.freeCompilerArgs.add('-Xskip-metadata-version-check')
  }
  // GeckoView asks for a newer compileSdk only for its own resources.
  tasks.configureEach { t -> if (t.name ==~ /check.*AarMetadata/) t.enabled = false }
}
`

// The engine runs each page in a process of its own. Android makes the app's
// Application object there too, but React Native has no business in them.
const MAIN_ONLY = `    // with-gecko: only the app itself, not the engine's page processes.
    val process = try { java.io.File("/proc/self/cmdline").readText().trim { it <= ' ' } } catch (e: Throwable) { packageName }
    if (process != packageName) return
`

module.exports = (config) => {
  config = withMainApplication(config, (cfg) => {
    const text = cfg.modResults.contents
    if (!text.includes('with-gecko')) {
      const next = text.replace('    super.onCreate()\n', (m) => m + MAIN_ONLY)
      if (next === text) throw new Error('with-gecko: MainApplication.onCreate looks different now')
      cfg.modResults.contents = next
    }
    return cfg
  })
  config = withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('// with-gecko')) cfg.modResults.contents += GRADLE
    return cfg
  })
  return withGradleProperties(config, (cfg) => {
    const set = (key, value) => {
      cfg.modResults = cfg.modResults.filter((p) => p.key !== key)
      cfg.modResults.push({ type: 'property', key, value })
    }
    set('android.minSdkVersion', '26')
    // One kind of phone per build: the engine is about 90 MB for each.
    set('reactNativeArchitectures', process.env.BIT_ANDROID_ABI || 'arm64-v8a')
    // Compressed in the APK: half the download.
    set('expo.useLegacyPackaging', 'true')
    set('org.gradle.jvmargs', '-Xmx5g -XX:MaxMetaspaceSize=1g')
    return cfg
  })
}

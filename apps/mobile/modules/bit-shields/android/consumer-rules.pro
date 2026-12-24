# BitShieldsHook in react-native-webview finds this class by reflection.
-keep class expo.modules.bitshields.BitShields { *; }
-keep class org.mozilla.** { *; }
-dontwarn org.mozilla.**

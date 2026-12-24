# Engine test

A bare browser on Mozilla's GeckoView (Firefox's engine). It answers one
question before Bit Browser moves off Android's WebView: does Google sign-in
work? It installs next to Bit Browser (`com.pixelbrowser.enginetest`) and
shares nothing with it. It sends GeckoView's own user agent, unchanged.

    ANDROID_HOME=/path/to/sdk gradle -p apps/engine-test assembleRelease

Signed with the machine's debug key, for testing only.

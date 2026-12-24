// Extends app.json. BIT_PLAY_BUILD=1 makes the Google Play build, which leaves
// out YouTube ad blocking (Play policy). BIT_TEST_BUILD=1 makes an app of its
// own, "Bit Test", that installs next to Bit Browser and shares nothing with it.
// Everything else lives in app.json.
module.exports = ({ config }) => {
  const test = process.env.BIT_TEST_BUILD === '1'
  return {
    ...config,
    ...(test && { name: 'Bit Test', android: { ...config.android, package: 'com.pixelbrowser.app.test' } }),
    extra: { ...(config.extra || {}), playBuild: process.env.BIT_PLAY_BUILD === '1', testBuild: test },
  }
}

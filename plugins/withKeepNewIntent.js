const { withMainActivity } = require('expo/config-plugins');

// Android can kill the app while the Google/Facebook page is open in the
// browser. The redirect back then restarts it and arrives in onNewIntent before
// React Native has loaded, where Expo drops it: the user had approved the sign
// in but landed on the login form again. Keeping the intent on the activity lets
// Linking.getInitialURL() (and so Expo Router) read the link once the app is up.
const MARKER = '// @fitnyx keep-new-intent';

module.exports = function withKeepNewIntent(config) {
  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== 'kt') throw new Error('withKeepNewIntent: MainActivity is expected to be Kotlin');
    let src = mod.modResults.contents;
    if (src.includes(MARKER)) return mod;
    const classStart = /class MainActivity : ReactActivity\(\) \{\n/;
    if (!classStart.test(src)) throw new Error('withKeepNewIntent: MainActivity class not found');
    if (src.includes('onNewIntent')) throw new Error('withKeepNewIntent: MainActivity already overrides onNewIntent');
    src = src.replace(
      classStart,
      (match) => `${match}  ${MARKER}
  override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

`,
    );
    mod.modResults.contents = src;
    return mod;
  });
};

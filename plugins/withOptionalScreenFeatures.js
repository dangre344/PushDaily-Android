const { withAndroidManifest } = require("@expo/config-plugins");

// "orientation": "portrait" makes Android imply a REQUIRED portrait screen,
// which hides the app from tablets, Chromebooks and XR on Play. The app still
// opens in portrait; this only stops the store from filtering devices out.
const FEATURES = ["android.hardware.screen.portrait", "android.hardware.screen.landscape"];

module.exports = function withOptionalScreenFeatures(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-feature"] = manifest["uses-feature"] || [];
    for (const name of FEATURES) {
      const existing = manifest["uses-feature"].find((f) => f.$?.["android:name"] === name);
      if (existing) existing.$["android:required"] = "false";
      else manifest["uses-feature"].push({ $: { "android:name": name, "android:required": "false" } });
    }
    return cfg;
  });
};

const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

config.resolver.sourceExts.push("mjs", "cjs");
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  "mesh-kit": path.resolve(__dirname, "modules/mesh-kit"),
};

module.exports = withNativeWind(config, { input: "./global.css" });

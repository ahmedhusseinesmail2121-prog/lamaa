const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Android blocks plain http in built apps. Allows it only while the API address is still http,
 * so switching EXPO_PUBLIC_API_URL to https turns this off by itself.
 */
module.exports = (config) => {
  if (!(process.env.EXPO_PUBLIC_API_URL || '').startsWith('http://')) return config;
  return withAndroidManifest(config, (c) => {
    c.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
    return c;
  });
};

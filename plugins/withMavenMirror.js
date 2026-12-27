/**
 * plugins/withMavenMirror.js
 *
 * Expo config plugin that makes Android release builds survive Maven Central
 * rate limiting.
 *
 * Why: SDK 57 pulls the Expo native modules (expo-ui, expo-dom-webview,
 * expo-application, expo-asset … the "📦" lines in the build log) as
 * pre-built artifacts from Maven Central. EAS builders share IP addresses, and
 * Maven Central answers bursts of requests from them with
 *   "Received status code 429 from server: Too Many Requests"
 * — which fails the whole build even though nothing in the app is wrong.
 *
 * What it does (applied every time EAS / `expo prebuild` generates android/):
 *   1. Puts Google's public Maven Central mirror in front of mavenCentral() in
 *      android/build.gradle (both `buildscript` and `allprojects`). The mirror
 *      serves the same artifacts; anything it doesn't have is a 404 and Gradle
 *      falls through to mavenCentral() as before.
 *      (Gradle does NOT fall through on a 429 — only on "not found" — which is
 *      why the mirror has to come FIRST rather than after.)
 *   2. Raises Gradle's retry count / initial back-off for repository requests
 *      in android/gradle.properties, so a short burst of throttling is waited
 *      out instead of failing the build. (Internal Gradle properties — if a
 *      Gradle upgrade ignores them nothing breaks.)
 *
 * To remove it: delete this file and its entry in app.json → expo.plugins.
 */

const { withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');

const MIRROR_URL = 'https://maven-central.storage-download.googleapis.com/maven2/';
const MARKER = '// mirror: see plugins/withMavenMirror.js';

const GRADLE_PROPERTIES = {
  // up to 6 retries, waiting 1s, 2s, 4s … 32s between them (~1 minute total)
  'systemProp.org.gradle.internal.repository.max.retries': '6',
  'systemProp.org.gradle.internal.repository.initial.backoff': '1000',
};

/** Inserts the mirror before every bare `mavenCentral()` line. Idempotent. */
function addMirror(contents) {
  if (contents.includes(MIRROR_URL)) return contents;
  return contents.replace(
    /^([ \t]*)mavenCentral\(\)[ \t]*$/gm,
    (_match, indent) => `${indent}maven { url '${MIRROR_URL}' } ${MARKER}\n${indent}mavenCentral()`,
  );
}

module.exports = function withMavenMirror(config) {
  config = withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language === 'groovy') {
      cfg.modResults.contents = addMirror(cfg.modResults.contents);
    } else {
      console.warn('[withMavenMirror] android/build.gradle is not Groovy — mirror not added.');
    }
    return cfg;
  });

  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults;
    Object.entries(GRADLE_PROPERTIES).forEach(([key, value]) => {
      const existing = props.find((p) => p.type === 'property' && p.key === key);
      if (existing) existing.value = value;
      else props.push({ type: 'property', key, value });
    });
    return cfg;
  });

  return config;
};

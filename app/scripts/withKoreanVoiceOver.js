const { withXcodeProject } = require('expo/config-plugins');

const name = 'Localize React Native VoiceOver in Korean';

module.exports = config => withXcodeProject(config, mod => {
  const project = mod.modResults;
  const { uuid, target } = project.getTarget('com.apple.product-type.application');
  const phases = target.buildPhases;
  if (phases.some(p => p.comment === name)) return mod;

  // 새 프로젝트는 pod install이 뒤에 Embed를 추가한다. 기존 iOS 프로젝트도 서명 전에 실행한다.
  const embed = phases.findIndex(p => p.comment === '[CP] Embed Pods Frameworks');
  project.addBuildPhase([], 'PBXShellScriptBuildPhase', name, uuid, {
    shellPath: '/bin/sh',
    shellScript: '/bin/sh "$SRCROOT/../scripts/ios/korean-voiceover.sh"',
    inputPaths: ['"$(PODS_XCFRAMEWORKS_BUILD_DIR)/React-Core-prebuilt/React.framework"'],
  });
  if (embed >= 0) phases.splice(embed, 0, phases.pop());
  return mod;
});

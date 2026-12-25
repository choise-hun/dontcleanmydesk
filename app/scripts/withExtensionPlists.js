const { withXcodeProject } = require('expo/config-plugins');

// node-xcode reuses the relative "Info.plist" reference across extension groups.
// Xcode requires a separate reference under each parent, even for identical names.
module.exports = config => withXcodeProject(config, mod => {
  const project = mod.modResults;
  const groups = Object.values(project.hash.project.objects.PBXGroup);
  const refs = project.pbxFileReferenceSection();
  const plist = name => groups.find(g => g.path?.replaceAll('"', '') === name)
    ?.children.find(c => refs[c.value]?.path?.replaceAll('"', '') === 'Info.plist');
  const widget = plist('ExpoWidgetsTarget');
  const share = plist('expo-sharing-extension');
  if (widget && widget.value === share?.value) {
    const id = project.generateUuid();
    refs[id] = { ...refs[widget.value] };
    refs[id + '_comment'] = 'Info.plist';
    widget.value = id;
  }
  return mod;
});

#!/bin/sh
# CocoaPods가 복사한 빌드 중간 산출물만 보완한다. 원본 XCFramework와 서명된 앱은 수정하지 않는다.
set -eu
strings="${PODS_XCFRAMEWORKS_BUILD_DIR:?}/React-Core-prebuilt/React.framework/RCTI18nStrings.bundle/ko.lproj/Localizable.strings"
/usr/bin/plutil -lint "$strings"

add_missing() {
  if ! /usr/libexec/PlistBuddy -c "Print :$1" "$strings" >/dev/null 2>&1; then
    /usr/libexec/PlistBuddy -c "Add :$1 string $2" "$strings"
  fi
}

# RN 0.88 RCTViewComponentView.mm의 원문과 설명으로 RCTLocalizedStringKey가 만든 키.
add_missing '-klAA4UZ' '라디오 버튼'
add_missing 'fQm6AybK' '선택됨'
add_missing 'pOmNq0xe' '선택 안 됨'

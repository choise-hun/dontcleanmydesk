import { Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

function QuickMemo() {
  'widget';
  return <VStack modifiers={[containerBackground('#F8F9F9', 'widget'), widgetURL('dontcleanmydesk:///?compose=1')]}>
    <Text modifiers={[font({ size: 32 }), foregroundStyle('#141516')]}>＋</Text>
    <Text modifiers={[font({ size: 15 }), foregroundStyle('#141516')]}>메모 쓰기</Text>
  </VStack>;
}

export default createWidget('QuickMemo', QuickMemo, {});

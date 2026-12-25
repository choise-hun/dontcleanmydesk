import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

function QuickMemo() {
  'widget';
  return <Column horizontalAlignment="center" verticalArrangement="center"
    modifiers={[fillMaxSize(), background('#F8F9F9'), openURL('dontcleanmydesk:///?compose=1')]}>
    <Text color="#141516" style={{ fontSize: 32 }}>＋</Text>
    <Text color="#141516" style={{ fontSize: 15 }}>메모 쓰기</Text>
  </Column>;
}

export default createWidget('QuickMemo', QuickMemo, {});

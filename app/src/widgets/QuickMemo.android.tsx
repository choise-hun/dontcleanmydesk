import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

function QuickMemo() {
  'widget';
  return <Column horizontalAlignment="center" verticalArrangement="center"
    modifiers={[fillMaxSize(), background('#F1F4F7'), openURL('dontcleanmydesk:///?compose=1')]}>
    <Text color="#B83D00" style={{ fontSize: 32 }}>＋</Text>
    <Text color="#1D1D1F" style={{ fontSize: 15 }}>메모 쓰기</Text>
  </Column>;
}

export default createWidget('QuickMemo', QuickMemo, {});

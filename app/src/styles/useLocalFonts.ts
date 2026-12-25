import { useFonts } from 'expo-font';

export function useLocalFonts() {
  const [loaded] = useFonts({
    Pretendard: require('../../assets/fonts/Pretendard.ttf'),
    InstrumentSerif: require('../../assets/fonts/InstrumentSerif.ttf'),
    NotoSerifKR: require('../../assets/fonts/NotoSerifKR.ttf'),
  });
  return loaded;
}

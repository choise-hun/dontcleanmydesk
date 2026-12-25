import { useEvent } from 'expo';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { Image, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Attachment, isValidLinkUrl, notes } from '@/data/notes';
import { useReduceMotion } from '@/features/settings/reduceMotion';
import { discardTemp } from '@/platform/pickFiles';
import { openPlayable } from '@/platform/playback';
import { themed } from '@/styles/usePalette';
import IconButton from '@/ui/IconButton';
import PressBox from '@/ui/PressBox';

import { formatDuration, linkDomain, parseInline, parseSegment } from './editorText';

export type StagedFile = Blob & { name?: string; uri: string };

const SEEK_STEP = 5;
const PLAY_FAILED = '이 기기에서 재생할 수 없어요';

/** 저장한 파일. 읽는 중이면 undefined, 기기에 없으면 null이다. 늦게 온 결과는 버린다. */
function useStoredUri(localUri: string | null): string | null | undefined {
  const [state, setState] = useState<{ from: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (!localUri) return undefined;
    let current = true;
    const done = (uri: string | null) => { if (current) setState({ from: localUri, uri }); };
    notes.readFile(localUri).then((file) => done((file as StagedFile | null)?.uri ?? null), (cause: unknown) => {
      console.warn('[media]', cause);
      done(null);
    });
    return () => { current = false; };
  }, [localUri]);
  if (!localUri) return null;
  return state?.from === localUri ? state.uri : undefined;
}

function VideoPlayer({ uri, ratio, onFail }: { uri: string; ratio: number; onFail: () => void }) {
  const styles = useStyles();
  const player = useVideoPlayer({ uri }, (created) => created.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const fail = useEffectEvent(onFail);
  useEffect(() => { if (status === 'error') fail(); }, [status]);
  // Android 전체 화면은 다른 액티비티라 앱이 뒤로 간 것으로 처리돼 재생이 끊긴다. 블록 안에서만 재생한다.
  return <VideoView player={player} nativeControls accessibilityLabel="첨부 영상" fullscreenOptions={{ enable: Platform.OS === 'ios' }}
    style={[styles.video, { aspectRatio: ratio }]} />;
}

function AudioPlayer({ uri, onFail }: { uri: string; onFail: () => void }) {
  const styles = useStyles();
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const { playing, currentTime, duration } = useAudioPlayerStatus(player);
  // 멈춘 동안에는 상태 이벤트가 오지 않아 옮긴 위치를 직접 기억한다.
  const [sought, setSought] = useState<number | null>(null);
  const position = playing ? currentTime : sought ?? currentTime;
  const [width, setWidth] = useState(0);
  const fail = useEffectEvent(onFail);
  useEffect(() => {
    // 오류는 이벤트 한 번으로만 오고 상태에 남지 않는다(Android는 곧바로 error가 빈 상태를 또 보낸다).
    // 그래서 빈 플레이어를 만들고, 듣기 시작한 뒤에 파일을 넣는다.
    const subscription = player.addListener('playbackStatusUpdate', ({ error, playing: started }) => {
      if (error) fail();
      if (started) setSought(null);
    });
    player.replace({ uri });
    player.play();
    return () => subscription.remove();
  }, [player, uri]);

  function seek(seconds: number) {
    const target = Math.min(Math.max(0, seconds), duration);
    setSought(target);
    void player.seekTo(target);
  }
  function toggle() {
    if (playing) { player.pause(); return; }
    if (duration > 0 && position >= duration - 0.2) seek(0);
    player.play();
  }

  const at = formatDuration(position * 1000);
  const total = formatDuration(duration * 1000);
  return <View style={styles.audio}>
    <PressBox testID="audioToggle" accessibilityLabel={playing ? '일시정지' : '재생'} style={styles.button} onPress={toggle}>
      <Text style={styles.buttonText}>{playing ? '일시정지' : '재생'}</Text>
    </PressBox>
    <PressBox testID="audioSeek" accessibilityRole="adjustable" accessibilityLabel="재생 위치" accessibilityValue={{ text: `${at} / ${total}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} style={styles.seek}
      onAccessibilityAction={({ nativeEvent }) => seek(position + (nativeEvent.actionName === 'increment' ? SEEK_STEP : -SEEK_STEP))}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onPress={({ nativeEvent }) => { if (width > 0) seek(duration * nativeEvent.locationX / width); }}>
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: `${duration > 0 ? Math.min(100, 100 * position / duration) : 0}%` }]} />
      </View>
    </PressBox>
    <Text testID="audioTime" style={styles.note}>{at} / {total}</Text>
  </View>;
}

/** 재생을 누른 동안에만 있다. 사라지면 플레이어를 놓고 재생용 사본을 지운다. */
function Playing({ kind, stagedUri, localUri, ratio, onFail }: {
  kind: Attachment['kind']; stagedUri?: string; localUri: string | null; ratio: number; onFail: () => void;
}) {
  const styles = useStyles();
  const [uri, setUri] = useState(stagedUri ?? null);
  const fail = useEffectEvent(onFail);
  useEffect(() => {
    if (stagedUri || !localUri) return undefined;
    let current = true;
    let opened: StagedFile | null = null;
    openPlayable(localUri).then((file) => {
      if (!current) { if (file) discardTemp(file); return; }
      opened = file;
      if (file) setUri(file.uri);
      else fail();
    }).catch((cause: unknown) => {
      console.warn('[media]', cause);
      if (current) fail();
    });
    return () => {
      current = false;
      if (opened) discardTemp(opened);
    };
  }, [stagedUri, localUri]);
  if (!uri) return <Text style={styles.note}>파일을 불러오는 중…</Text>;
  return kind === 'video' ? <VideoPlayer uri={uri} ratio={ratio} onFail={onFail} /> : <AudioPlayer uri={uri} onFail={onFail} />;
}

export function FileBlock({ attachment, staged, title, actions, playing, onPlay, onStop, onZoom }: {
  attachment: Attachment | null; staged?: StagedFile; title: string; actions: ReactNode;
  playing: boolean; onPlay: () => void; onStop: () => void; onZoom: (uri: string) => void;
}) {
  const styles = useStyles();
  const storedUri = useStoredUri(staged ? null : attachment?.localUri ?? null);
  const uri = staged?.uri ?? storedUri;
  const [failed, setFailed] = useState(false);
  const kind = attachment?.kind ?? (staged?.type.startsWith('video/') ? 'video' : staged?.type.startsWith('audio/') ? 'music' : 'image');
  const ratio = attachment?.width && attachment.height ? attachment.width / attachment.height : null;

  let body: ReactNode;
  if (!attachment && !staged) body = <Text style={styles.note}>첨부를 찾을 수 없어요 (원본 참조 유지)</Text>;
  else if (uri === undefined) body = <Text style={styles.note}>파일을 불러오는 중…</Text>;
  else if (uri === null) body = <Text testID="fileMissing" style={styles.note}>이 기기에서 파일을 찾을 수 없어요</Text>;
  else if (kind === 'image') {
    body = failed ? <Text style={styles.note}>이 기기에서 표시할 수 없어요</Text>
      : <PressBox testID="imageZoom" accessibilityRole="imagebutton" accessibilityLabel="이미지 크게 보기" style={styles.zoom} onPress={() => onZoom(uri)}>
        <Image source={{ uri }} resizeMode="contain" resizeMethod="resize" onError={() => setFailed(true)}
          style={[styles.image, ratio ? { aspectRatio: ratio } : styles.wide]} />
      </PressBox>;
  } else {
    const name = kind === 'video' ? '영상' : title.trim() || '음악';
    const length = formatDuration(attachment?.durationMs ?? null);
    body = <>
      <View style={styles.media}>
        <Text style={styles.mediaName}>{name}</Text>
        {!!length && !(playing && kind === 'music') && <Text style={styles.note}>{length}</Text>}
        {!playing && <PressBox testID="mediaPlay" accessibilityLabel={`${name} 재생`} style={styles.button}
          onPress={() => { setFailed(false); onPlay(); }}>
          <Text style={styles.buttonText}>재생</Text>
        </PressBox>}
      </View>
      {playing && <Playing kind={kind} stagedUri={staged?.uri} localUri={attachment?.localUri ?? null} ratio={ratio ?? 16 / 9}
        onFail={() => { setFailed(true); onStop(); }} />}
      {failed && <Text testID="mediaFailed" accessibilityLiveRegion="polite" style={styles.note}>{PLAY_FAILED}</Text>}
    </>;
  }
  return <View testID="mediaBlock" style={styles.block}>{actions}{body}</View>;
}

export function LinkBlock({ url, title, actions, onOpen }: { url: string; title: string | null; actions: ReactNode; onOpen: (url: string) => void }) {
  const styles = useStyles();
  return <View testID="mediaBlock" style={styles.block}>
    {actions}
    {isValidLinkUrl(url) ? <PressBox testID="linkCard" accessibilityRole="link" style={styles.link} onPress={() => onOpen(url)}>
      {!!title && <Text style={styles.linkTitle}>{title}</Text>}
      <Text style={styles.linkDomain}>{linkDomain(url)}</Text>
      <Text style={styles.note}>{url}</Text>
    </PressBox> : <Text style={styles.note}>사용할 수 없는 링크예요</Text>}
  </View>;
}

export function ImageViewer({ uri, onClose }: { uri: string; onClose: () => void }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  return <Modal presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
    <View accessibilityViewIsModal style={[styles.viewer, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.viewerHead}><IconButton testID="viewerClose" icon="close" label="닫기" onPress={onClose} /></View>
      <Image source={{ uri }} resizeMode="contain" resizeMethod="resize" accessible accessibilityRole="image" accessibilityLabel="첨부 이미지 크게 보기"
        style={styles.viewerImage} />
    </View>
  </Modal>;
}

function Inline({ line }: { line: string }) {
  const styles = useStyles();
  return parseInline(line).map(({ text, mark }, index) => <Text key={index} style={mark && styles[mark]}>{text}</Text>);
}

export function MarkdownPreview({ texts, renderBlock }: { texts: readonly string[]; renderBlock: (index: number) => ReactNode }) {
  const styles = useStyles();
  return <View testID="editorPreview" accessibilityLabel="미리보기" style={styles.preview}>
    {texts.map((_, index) => <View key={index} style={styles.previewPart}>
      {parseSegment(texts, index).map(({ kind, lines }, at) => lines.map((line, n) => <View key={`${at}-${n}`} style={styles.line}>
        {kind !== 'p' && <Text style={styles.previewText}>{kind === 'ul' ? '•' : `${n + 1}.`}</Text>}
        <Text style={[styles.previewText, styles.lineText]}><Inline line={line} /></Text>
      </View>))}
      {index < texts.length - 1 && renderBlock(index)}
    </View>)}
  </View>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  block: { gap: 8, padding: 12, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock, backgroundColor: tokens.bg },
  note: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 13, color: tokens.muted },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
  zoom: { minHeight: 44, alignItems: 'flex-start' },
  image: { height: 160, maxWidth: '100%' },
  wide: { width: '100%' },
  video: { width: '100%', maxHeight: 360, backgroundColor: tokens.bg },
  media: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 44 },
  mediaName: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 14, fontWeight: '700', color: tokens.ink },
  audio: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  seek: { flex: 1, minWidth: 80, minHeight: 44, justifyContent: 'center' },
  track: { height: 4, backgroundColor: tokens.surface2 },
  fill: { height: 4, backgroundColor: tokens.ink },
  link: { minHeight: 44, gap: 2 },
  linkTitle: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  linkDomain: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 15, fontWeight: '700', color: tokens.ink },
  viewer: { flex: 1, backgroundColor: tokens.surface },
  viewerHead: { alignItems: 'flex-end', paddingHorizontal: 8, paddingVertical: 4 },
  viewerImage: { flex: 1 },
  preview: { gap: 8, padding: 12, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock, backgroundColor: tokens.bg },
  previewPart: { gap: 8 },
  previewText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, lineHeight: 26, color: tokens.ink },
  line: { flexDirection: 'row', gap: 8 },
  lineText: { flex: 1 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
}));

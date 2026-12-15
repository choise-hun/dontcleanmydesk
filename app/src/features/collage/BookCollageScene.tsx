import { Canvas, Group, Image, Path, Rect, Skia, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useNotes, type Item } from '@/data/notes';
import { cardDims } from '@/desk/geometry';
import { AtmosphereLayers, BackdropLayer, PageMarkersLayer, PieceNode, SpreadLayer } from '@/desk/preview/CollageScene';
import { collageConfig, getDensity, SKIN_BY_TYPE } from '@/desk/preview/collageLayout';
import { collageFace } from '@/platform/collageText.web';
import { collageAlgoConfig as config } from './collageAlgo';
import { spreadCorners, useBookCollage, type BookSceneProps } from './useBookCollage.web';

function Face({ item, uri, w, h, onError, report }: {
  report: (delta: number) => void; item: Item; uri: string | null; w: number; h: number; onError: () => void;
}) {
  const [revision] = useState(item);
  const [image, setImage] = useState<SkImage | null>(null);
  useEffect(() => {
    let active = true;
    void collageFace(revision, w, h, uri).then(bytes => {
      if (!active) return;
      const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
      if (!image) throw new Error('Cannot decode collage face');
      setImage(image);
    }).catch(() => { if (active) onError(); });
    return () => { active = false; };
    // The parent keys this cache by item revision, local media and dimensions.
  }, [revision, w, h, uri, onError]);
  useEffect(() => {
    if (!image) return;
    report(1);
    return () => report(-1);
  }, [image, report]);
  return image
    ? <Image image={image} x={-w / 2} y={-h / 2} width={w} height={h} fit="fill" />
    : <Rect x={-w / 2} y={-h / 2} width={w} height={h} color={collageConfig.palette.paper} />;
}

export default function BookCollageScene(props: BookSceneProps) {
  const { size, items, onError } = props;
  const { attachments } = useNotes();
  const { surfaceRef, poses, spread, motion } = useBookCollage(props);
  const [loaded, setLoaded] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [time, setTime] = useState(0);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!motion) return;
    const duration = reduceMotion ? config.reducedMotionMs : motion.shook ? config.shakeMs : config.enterMs;
    let frame = requestAnimationFrame(function tick(now) {
      setTime(now);
      if (now - motion.startedAt < duration) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [motion, reduceMotion]);
  const report = useCallback((delta: number) => setLoaded(count => count + delta), []);
  const { unit } = getDensity(size, items.length);
  const faces = useMemo(() => new Map(items.map(item => {
    const { w, h } = cardDims(SKIN_BY_TYPE[item.type], unit);
    const uri = item.thumbnailLocalUri ?? (item.type === 'image'
      ? attachments.find(a => a.itemId === item.id && a.kind === 'image')?.localUri ?? null : null);
    const key = [item.id, item.updatedAt, w, h, uri].join(':');
    return [item.id, { piece: { ...item, title: item.title ?? '', caption: '', seed: 0 },
      face: <Face report={report} key={key} item={item} uri={uri} w={w} h={h} onError={onError} /> }];
  })), [items, unit, attachments, onError, report]);
  const elapsed = motion ? Math.max(0, time - motion.startedAt) : Infinity;
  const enter = Math.min(1, elapsed / (reduceMotion ? config.reducedMotionMs : config.enterMs));
  const exit = Math.min(1, elapsed / (reduceMotion ? config.reducedMotionMs : config.exitMs));
  const shake = motion?.shook ? Math.min(1, elapsed / (reduceMotion ? config.reducedMotionMs : config.shakeMs)) : 1;
  const spreadShakeX = reduceMotion ? 0 : config.shakePx * (1 - shake) * Math.sin(shake * Math.PI * 6);
  const exiting = exit < 1 ? motion?.exited ?? [] : [];
  const visible = poses.map(pose => {
    const progress = motion?.entered.has(pose.id) ? enter : 1;
    return { pose: progress === 1 || reduceMotion ? pose : { ...pose, x: pose.x * (1 - (1 - progress) ** 3) },
      opacity: progress };
  });
  const cards = [...visible, ...exiting.map(pose => ({
    pose: reduceMotion ? pose : { ...pose, x: pose.x * (1 - exit) },
    opacity: 1 - exit,
  }))].sort((a, b) => a.pose.z - b.pose.z);
  return (
    <div ref={surfaceRef} data-collage-surface aria-busy={loaded !== cards.length}
      tabIndex={0} role="region" aria-label="노트 콜라주" aria-keyshortcuts="Shift+S"
      style={{ width: '100%', height: '100%', touchAction: 'none' }}>
      <Canvas style={size}>
        <BackdropLayer />
        <Group transform={[{ translateX: spreadShakeX }]}>
          <SpreadLayer spread={spread} paper="plain" />
          {spreadCorners(spread).map(({ x, y }, index) => {
            const dx = index % 2 ? -12 : 12;
            const dy = index < 2 ? 12 : -12;
            return <Path key={index} path={`M ${x + dx} ${y} L ${x + dx} ${y + dy} L ${x} ${y + dy} Z`}
              color={collageConfig.palette.paperBorder} />;
          })}
          {reduceMotion && shake < 1 && <Rect x={spread.cx - spread.width / 2} y={spread.cy - spread.height / 2}
            width={spread.width} height={spread.height} color={collageConfig.palette.shadow}
            style="stroke" strokeWidth={2} opacity={1 - shake} />}
        </Group>
        {cards.map(({ pose, opacity }) => {
          const card = faces.get(pose.id);
          return card && <Group key={pose.id} opacity={opacity}>
            <PieceNode piece={card.piece} pose={pose} spread={spread} unit={unit}>{card.face}</PieceNode>
          </Group>;
        })}
        <Group transform={[{ translateX: spreadShakeX }]}><PageMarkersLayer spread={spread} /></Group>
        <AtmosphereLayers size={size} light="afternoon" sway={0} />
      </Canvas>
    </div>
  );
}

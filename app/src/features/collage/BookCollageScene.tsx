import { Canvas, Image, Rect, Skia, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useNotes, type Item } from '@/data/notes';
import { cardDims } from '@/desk/geometry';
import { AtmosphereLayers, BackdropLayer, PageMarkersLayer, PieceNode, SpreadLayer } from '@/desk/preview/CollageScene';
import { collageConfig, getDensity, SKIN_BY_TYPE } from '@/desk/preview/collageLayout';
import { collageFace } from '@/platform/collageText.web';
import { useBookCollage, type BookSceneProps } from './useBookCollage.web';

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
  const { surfaceRef, poses, spread } = useBookCollage(props);
  const [loaded, setLoaded] = useState(0);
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
  return (
    <div ref={surfaceRef} data-collage-surface aria-busy={loaded !== poses.length} style={{ width: '100%', height: '100%', touchAction: 'none' }}>
      <Canvas style={size}>
        <BackdropLayer />
        <SpreadLayer spread={spread} paper="plain" />
        {[...poses].sort((a, b) => a.z - b.z).map(pose => {
          const card = faces.get(pose.id);
          return card && <PieceNode key={pose.id} piece={card.piece} pose={pose} spread={spread} unit={unit}>
            {card.face}
          </PieceNode>;
        })}
        <PageMarkersLayer spread={spread} />
        <AtmosphereLayers size={size} light="afternoon" sway={0} />
      </Canvas>
    </div>
  );
}

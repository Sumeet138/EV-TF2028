// Compositions for the backup demo video (docs/demo-script.md). Screens come from scripts/capture.mjs.
import { Composition } from 'remotion';
import { DEMO_FRAMES, Demo } from './Demo';
import { FPS, H, W } from './theme';

export function Root() {
  return <Composition id="Demo" component={Demo} durationInFrames={DEMO_FRAMES} fps={FPS} width={W} height={H} />;
}

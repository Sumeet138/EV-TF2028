// The app's palette and typefaces (client/src/styles/tokens.css, DESIGN.md), loaded for the video.
import { loadFont as loadAnek } from '@remotion/google-fonts/AnekLatin';
import { loadFont as loadHind } from '@remotion/google-fonts/Hind';

export const display = loadAnek('normal', { weights: ['600', '700', '800'], subsets: ['latin'] }).fontFamily;
export const body = loadHind('normal', { weights: ['400', '500', '600'], subsets: ['latin'] }).fontFamily;

export const C = {
  ink: '#10201F',
  inkSoft: '#44575A',
  chalk: '#F7F8F6',
  stone: '#FBFBF8',
  line: '#C9D3CD',
  marigold: '#FFB000',
  rani: '#D6085E',
  mist: '#BFD0CC',
};

export const FPS = 30;
export const W = 1920;
export const H = 1080;

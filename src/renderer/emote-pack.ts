// Набор эмоций CC0 1.0 из репозитория KosmX/Emotecraft-emotes. Движок EmoteCraft сюда не входит.
import type { EmoteDocument, EmoteEntry } from './emote-clip';
import e0 from './emotes/bend_sit.json';
import e1 from './emotes/bow1.json';
import e2 from './emotes/bow2.json';
import e3 from './emotes/BPS_bloop.json';
import e4 from './emotes/campfire_sit1.json';
import e5 from './emotes/club_penguin_dance.json';
import e6 from './emotes/cool_sit.json';
import e7 from './emotes/cross.json';
import e8 from './emotes/dab.json';
import e9 from './emotes/do_eternal_rest_and_respawn.json';
import e10 from './emotes/F.json';
import e11 from './emotes/floss_dance3.json';
import e12 from './emotes/floss.json';
import e13 from './emotes/grace.json';
import e14 from './emotes/headball.json';
import e15 from './emotes/headspin.json';
import e16 from './emotes/headyeet.json';
import e17 from './emotes/heart.json';
import e18 from './emotes/hearthands.json';
import e19 from './emotes/hug.json';
import e20 from './emotes/hunchback.json';
import e21 from './emotes/Inspect.json';
import e22 from './emotes/into_pieces.json';
import e23 from './emotes/item.json';
import e24 from './emotes/jump.json';
import e25 from './emotes/jumping jacks.json';
import e26 from './emotes/lay_down5.json';
import e27 from './emotes/lean.json';
import e28 from './emotes/lejat.json';
import e29 from './emotes/lookaround.json';
import e30 from './emotes/make_gestures.json';
import e31 from './emotes/meditation_fly.json';
import e32 from './emotes/meeting.json';
import e33 from './emotes/narutonew.json';
import e34 from './emotes/nervous.json';
import e35 from './emotes/orange justice.json';
import e36 from './emotes/penguin.json';
import e37 from './emotes/selfie.json';
import e38 from './emotes/shake.json';
import e39 from './emotes/sit.json';
import e40 from './emotes/sitting.json';
import e41 from './emotes/take the l.json';
import e42 from './emotes/the_dab.json';
import e43 from './emotes/tpose.json';
import e44 from './emotes/Twerk.json';

const FILES = [e0, e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11, e12, e13, e14, e15, e16, e17, e18, e19, e20, e21, e22, e23, e24, e25, e26, e27, e28, e29, e30, e31, e32, e33, e34, e35, e36, e37, e38, e39, e40, e41, e42, e43, e44] as EmoteDocument[];

export function packEmotes(): EmoteEntry[] {
  return FILES.map((document, index) => ({
    id: 'cc0-' + index,
    name: String(document.name || 'emote'),
    document,
  }));
}

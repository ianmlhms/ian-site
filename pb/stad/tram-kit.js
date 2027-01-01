// The cab, the rules and the sounds of the tram simulator (pb/train-sim) for this game. They are plain scripts that
// fill window.TS; they are only fetched when somebody gets into a tram. The versions are kept by scripts/stad/hashes.py.
const SOUND = ['audio.js?v=4b4593b880'],
  CAB = ['config.js?v=30d178af48', 'sim.js?v=857ccd4e1c', 'cab-kit.js?v=f779a91c91', 'cab-parts.js?v=ecb1010606', 'cab-desks.js?v=9820b2ebf7', 'cab-train.js?v=b7b435c032', 'cab.js?v=0088d661f9'],
  SURVEY = 'data/luxtram-track.json?v=6ee649dda3';
const loaded = new Map();
function script(name) {
  if (!loaded.has(name))
    loaded.set(
      name,
      new Promise((done, fail) => {
        const s = document.createElement('script');
        s.src = '/pb/train-sim/' + name;
        s.onload = done;
        s.onerror = () => {
          loaded.delete(name); // the next try fetches it again
          fail(Error('not loaded: ' + name));
        };
        document.head.append(s);
      }),
    );
  return loaded.get(name);
}
async function inOrder(names) {
  for (const name of names) await script(name);
  return window.TS;
}
export const soundKit = () => inOrder(SOUND);
export async function cabKit() {
  const survey = fetch('/pb/train-sim/' + SURVEY).then((r) => {
    if (!r.ok) throw Error('not loaded: ' + SURVEY);
    return r.json();
  });
  return Promise.all([inOrder(CAB), survey]);
}

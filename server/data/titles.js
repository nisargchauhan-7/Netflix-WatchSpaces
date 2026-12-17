// Authored test titles. All three are Blender Foundation open movies (CC-BY 3.0), so they are
// legal to use as sample video. IMPORTANT: the `ts` values are authored estimates; open each clip,
// scrub through it and adjust timestamps (or upload a corrected timeline in the Admin page) so that
// cards line up with what is on screen. Facts in `trivia` are production facts, independent of timing.
const BUCKET = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample';

const bigBuckBunny = {
  name: 'Big Buck Bunny',
  description: 'A giant, gentle rabbit is bullied by three woodland rodents and plans an elaborate, trap-filled revenge. Blender Foundation open movie.',
  durationSeconds: 596, genres: ['Animation', 'Comedy', 'Family'], year: 2008,
  videoAssetUrl: `${BUCKET}/BigBuckBunny.mp4`,
  streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', // public multi-quality HLS copy (240p to 1080p)
  events: [
    { id: 'bbb_s1', ts: 0, endTs: 40, type: 'scene', name: 'A quiet forest morning', text: 'The forest wakes up and Big Buck Bunny steps out to enjoy a calm, sunny morning.' },
    { id: 'bbb_c1', ts: 12, endTs: 120, type: 'character', characterId: 'big_buck', name: 'Big Buck Bunny', text: 'A huge, good-natured rabbit who lives in a peaceful meadow and only wants to be left alone.' },
    { id: 'bbb_t1', ts: 20, type: 'trivia', text: 'Big Buck Bunny was produced by the Blender Foundation as the "Peach" open movie project, and it was made entirely with the open-source Blender software.' },
    { id: 'bbb_sub1', ts: 25, endTs: 40, type: 'subtitle', text: 'A calm morning in the meadow.', alternates: { hi: 'घास के मैदान में एक शांत सुबह।', es: 'Una mañana tranquila en el prado.', gu: 'ઘાસના મેદાનમાં એક શાંત સવાર.' } },
    { id: 'bbb_g1', ts: 40, endTs: 200, type: 'glossary', term: 'Open movie', definition: 'A film whose source files, models and tools are released openly so that others can study, reuse and remix them.' },
    { id: 'bbb_s2', ts: 150, endTs: 260, type: 'scene', name: 'The bullies arrive', text: 'Three rodents show up and start tormenting the forest\'s smaller creatures and Big Buck Bunny.' },
    { id: 'bbb_c2', ts: 160, endTs: 400, type: 'character', characterId: 'frank', name: 'Frank', text: 'The flying squirrel leader of the three rodent bullies.' },
    { id: 'bbb_c3', ts: 165, endTs: 400, type: 'character', characterId: 'rinky', name: 'Rinky', text: 'The smaller squirrel who tags along with Frank and Gimera.' },
    { id: 'bbb_c4', ts: 170, endTs: 400, type: 'character', characterId: 'gimera', name: 'Gimera', text: 'The chinchilla member of the trio of rodents.' },
    { id: 'bbb_t2', ts: 190, type: 'trivia', text: 'The film was directed by Sacha Goedegebure and first released in 2008.' },
    { id: 'bbb_vp1', ts: 200, endTs: 215, type: 'variationPoint', variationId: 'bbb_v1', options: [
      { id: 'a', label: 'Original caption', text: 'The bullies are up to no good.' },
      { id: 'b', label: 'Playful caption', text: 'Uh-oh. Trouble on four little legs.' },
      { id: 'c', label: 'Dramatic caption', text: 'Peace in the meadow is about to end.' },
    ] },
    { id: 'bbb_s3', ts: 300, endTs: 420, type: 'scene', name: 'Big Buck plans his revenge', text: 'Pushed too far, Big Buck Bunny starts building clever traps for the three rodents.' },
    { id: 'bbb_t3', ts: 330, type: 'trivia', priority: 'low', text: 'Big Buck Bunny is released under the Creative Commons Attribution 3.0 licence, so it can be freely shared and reused with credit.' },
    { id: 'bbb_g2', ts: 340, endTs: 500, type: 'glossary', term: 'Slapstick', definition: 'Physical comedy built around exaggerated accidents, chases and mishaps.' },
    { id: 'bbb_s4', ts: 430, endTs: 560, type: 'scene', name: 'The traps spring', text: 'The rodents wander into Big Buck Bunny\'s carefully prepared traps, one after another.' },
    { id: 'bbb_vp2', ts: 470, endTs: 490, type: 'variationPoint', variationId: 'bbb_v2', options: [
      { id: 'a', label: 'Original caption', text: 'The traps are ready.' },
      { id: 'b', label: 'Playful caption', text: 'Payback time, fluffy style.' },
    ] },
    { id: 'bbb_t4', ts: 520, type: 'trivia', text: 'The Peach project was a training and production effort for open-source 3D animation, and its characters and models are available for anyone to download.' },
    { id: 'bbb_s5', ts: 560, endTs: 596, type: 'scene', name: 'Quiet again', text: 'With the bullies dealt with, the meadow settles back into peace and the film ends.' },
  ],
};

const sintel = {
  name: 'Sintel',
  description: 'A lone young woman raises an injured baby dragon, loses it, and sets out on a long, dangerous search to find it again. Blender Foundation open movie.',
  durationSeconds: 888, genres: ['Animation', 'Fantasy', 'Drama'], year: 2010,
  videoAssetUrl: `${BUCKET}/Sintel.mp4`,
  streamUrl: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8', // public multi-quality HLS copy
  events: [
    { id: 'sin_s1', ts: 0, endTs: 150, type: 'scene', name: 'A lone traveller', text: 'Sintel, a young woman, travels alone through a harsh frozen landscape.' },
    { id: 'sin_c1', ts: 20, endTs: 888, type: 'character', characterId: 'sintel', name: 'Sintel', text: 'The determined young warrior at the centre of the story.' },
    { id: 'sin_t1', ts: 60, type: 'trivia', text: 'Sintel was made by the Blender Foundation as the "Durian" open movie project and was released in 2010.' },
    { id: 'sin_s2', ts: 200, endTs: 420, type: 'scene', name: 'A baby dragon', text: 'Sintel finds a wounded baby dragon, cares for it, and the two form a bond.' },
    { id: 'sin_c2', ts: 210, endTs: 888, type: 'character', characterId: 'scales', name: 'Scales', text: 'The baby dragon that Sintel rescues and befriends.' },
    { id: 'sin_t2', ts: 250, type: 'trivia', text: 'Sintel was directed by Colin Levy.' },
    { id: 'sin_g1', ts: 300, endTs: 888, type: 'glossary', term: 'Quest', definition: 'A long journey undertaken to find something or someone, often through danger.' },
    { id: 'sin_vp1', ts: 420, endTs: 440, type: 'variationPoint', variationId: 'sin_v1', options: [
      { id: 'a', label: 'Original caption', text: 'Years pass. The search goes on.' },
      { id: 'b', label: 'Dramatic caption', text: 'Time cannot cool a promise.' },
    ] },
    { id: 'sin_s3', ts: 450, endTs: 760, type: 'scene', name: 'The long search', text: 'Sintel travels far and wide in search of her dragon, facing hardship along the way.' },
    { id: 'sin_t3', ts: 600, type: 'trivia', text: 'Like Big Buck Bunny, Sintel is licensed under Creative Commons Attribution 3.0.' },
    { id: 'sin_s4', ts: 760, endTs: 888, type: 'scene', name: 'The final confrontation', text: 'The search ends in a tense face-off with a dragon, and the story reaches its emotional conclusion.' },
  ],
};

const elephantsDream = {
  name: 'Elephants Dream',
  description: 'Two men, Proog and Emo, explore a vast surreal machine world in the first Blender open movie.',
  durationSeconds: 653, genres: ['Animation', 'Sci-Fi', 'Fantasy'], year: 2006,
  videoAssetUrl: `${BUCKET}/ElephantsDream.mp4`,
  events: [
    { id: 'ed_s1', ts: 0, endTs: 120, type: 'scene', name: 'The machine world', text: 'Two figures walk through a huge, strange, mechanical environment.' },
    { id: 'ed_c1', ts: 15, endTs: 653, type: 'character', characterId: 'proog', name: 'Proog', text: 'The older, more experienced of the two men, who guides Emo through the world.' },
    { id: 'ed_c2', ts: 20, endTs: 653, type: 'character', characterId: 'emo', name: 'Emo', text: 'The younger, more sceptical and anxious of the two men.' },
    { id: 'ed_t1', ts: 40, type: 'trivia', text: 'Elephants Dream was the first Blender open movie, made under the "Orange" project and released in 2006.' },
    { id: 'ed_g1', ts: 90, endTs: 653, type: 'glossary', term: 'Surreal', definition: 'Dreamlike and bizarre, with imagery that does not follow everyday logic.' },
    { id: 'ed_s2', ts: 200, endTs: 450, type: 'scene', name: 'Disagreement', text: 'Proog and Emo disagree about what they are seeing and what to do next.' },
    { id: 'ed_t2', ts: 260, type: 'trivia', text: 'The film was directed by Bassam Kurdali.' },
    { id: 'ed_vp1', ts: 300, endTs: 320, type: 'variationPoint', variationId: 'ed_v1', options: [
      { id: 'a', label: 'Original caption', text: 'Something about this place feels wrong.' },
      { id: 'b', label: 'Playful caption', text: 'This place has questionable interior design.' },
    ] },
    { id: 'ed_s3', ts: 450, endTs: 653, type: 'scene', name: 'Final confrontation', text: 'The story builds to its strange and dramatic ending.' },
  ],
};

// A playable series: the Blender Foundation open movies (all CC-BY 3.0) shown as episodes, so the series features
// (seasons, episode list, watched and remaining, next episode) can be used with real video.
const openMovies = {
  name: 'Blender Open Movies',
  description: 'Short films made openly by the Blender Foundation, shown as one anthology. Every episode is free to share under Creative Commons Attribution 3.0.',
  durationSeconds: 653, genres: ['Animation', 'Fantasy'], year: 2006, kind: 'series', category: 'cartoon',
  seasons: [
    { number: 1, name: 'Season 1', episodes: [
      { number: 1, name: 'Big Buck Bunny', minutes: 10, overview: 'A giant, gentle rabbit plans a trap-filled revenge on three bullies.', videoAssetUrl: `${BUCKET}/BigBuckBunny.mp4`, streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
      { number: 2, name: 'Elephants Dream', minutes: 11, overview: 'Two men explore a vast, surreal machine world.', videoAssetUrl: `${BUCKET}/ElephantsDream.mp4` },
      { number: 3, name: 'Sintel', minutes: 15, overview: 'A young woman searches for the baby dragon she befriended.', videoAssetUrl: `${BUCKET}/Sintel.mp4`, streamUrl: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8' },
    ] },
    { number: 2, name: 'Season 2', episodes: [
      { number: 1, name: 'Tears of Steel', minutes: 12, overview: 'Warriors and scientists try to fix the past with a robot-filled future at stake.', videoAssetUrl: `${BUCKET}/TearsOfSteel.mp4` },
    ] },
  ],
};

module.exports = { titles: [bigBuckBunny, sintel, elephantsDream], series: [openMovies] };

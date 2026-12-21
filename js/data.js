// Game content: corals, gadgets, missions, events, reef stages.
window.CC = window.CC || {};

CC.ZONES = ['Shallows', 'Mid reef', 'Deep'];

// time = seconds per growth stage (sprout -> juvenile -> grown)
// zone = preferred depth (-1 = anywhere), heat/poll = tolerance (higher is tougher)
CC.CORALS = [
  { id: 'brain', name: 'Brain coral', blurb: 'Tough, chunky and forgiving. The perfect first coral.', cost: 10, time: 18, value: 18, zone: -1, heat: 1.6, poll: 1.3, unlock: 0, color: '#5fd0a4' },
  { id: 'staghorn', name: 'Staghorn', blurb: 'Branches out fast and pays well, but wilts in a heat wave. Loves the shallows.', cost: 15, time: 20, value: 26, zone: 0, heat: 0.75, poll: 0.9, unlock: 0, color: '#ff9a76' },
  { id: 'bubble', name: 'Bubble coral', blurb: 'Squishy bubbles that like the middle depths.', cost: 20, time: 26, value: 36, zone: 1, heat: 1.1, poll: 1, unlock: 1, color: '#f7f08a' },
  { id: 'table', name: 'Table coral', blurb: 'A wide purple tabletop for little fish to hide under. Shallows only, please.', cost: 30, time: 32, value: 55, zone: 0, heat: 0.9, poll: 0.9, unlock: 3, color: '#b48cf2' },
  { id: 'pillar', name: 'Pillar coral', blurb: 'Fuzzy towers that rise up from the mid reef.', cost: 35, time: 36, value: 64, zone: 1, heat: 1.0, poll: 1.1, unlock: 5, color: '#ffd6a5' },
  { id: 'seafan', name: 'Sea fan', blurb: 'A lacy magenta fan that sways in deep water.', cost: 40, time: 38, value: 74, zone: 2, heat: 1.2, poll: 0.8, unlock: 6, color: '#ff5fa2' },
  { id: 'elkhorn', name: 'Elkhorn', blurb: 'Golden antlers. Slow, valuable and very sun-hungry.', cost: 55, time: 46, value: 100, zone: 0, heat: 0.8, poll: 0.8, unlock: 8, color: '#f2b53a' },
  { id: 'sun', name: 'Sun coral', blurb: 'Glowing orange polyps that need no sunlight at all. Happiest in the deep.', cost: 70, time: 50, value: 128, zone: 2, heat: 1.3, poll: 1, unlock: 9, color: '#ff7b29' },
];

// power: + produces, - consumes. Arrays are per level 1..3.
CC.SYSTEMS = [
  { id: 'solar', name: 'Solar buoy', blurb: 'Floats on the surface and sends sunlight down as power for your gadgets.', cost: 40, up: [60, 110], power: [5, 8, 12], radius: [0, 0, 0], unlock: 3 },
  { id: 'sensor', name: 'Reef sensor', blurb: 'Reads temperature and water, reveals hidden good and bad spots, forecasts trouble early and gives a small growth boost nearby.', cost: 50, up: [70, 120], power: [-1, -1, -2], radius: [2, 3, 4], growth: [0.1, 0.15, 0.2], lead: [12, 20, 30], unlock: 4 },
  { id: 'filter', name: 'Filter garden', blurb: 'Urchins and sponges graze algae and filter murky water nearby. Needs no power.', cost: 60, up: [80, 130], power: [0, 0, 0], radius: [1, 2, 2], unlock: 5 },
  { id: 'guard', name: 'Star guard bot', blurb: 'A plucky little robot that zaps crown-of-thorns starfish wandering into range.', cost: 90, up: [90, 150], power: [-2, -2, -3], radius: [2, 3, 4], rate: [3, 2, 1.2], unlock: 6 },
  { id: 'chill', name: 'Chill pump', blurb: 'Pumps cool deep water over nearby corals so heat waves can’t bleach them.', cost: 80, up: [90, 140], power: [-2, -2, -3], radius: [1, 2, 3], cool: [0.7, 1, 1], unlock: 7 },
  { id: 'feeder', name: 'Plankton feeder', blurb: 'Drips tasty plankton. Corals nearby grow much faster.', cost: 70, up: [90, 140], power: [-1, -1, -2], radius: [1, 1, 2], growth: [0.25, 0.35, 0.45], unlock: 8 },
  { id: 'biorock', name: 'Biorock frame', blurb: 'A gently electrified frame that grows new reef rock. Big growth and healing nearby.', cost: 120, up: [140, 200], power: [-3, -3, -4], radius: [1, 2, 2], growth: [0.4, 0.55, 0.7], heal: [1, 1.5, 2], unlock: 9 },
];

// goal() returns [current, needed]. start = special setup when the mission begins.
CC.MISSIONS = [
  { title: 'First sprouts', text: 'Pick Brain coral in the build menu at the bottom, then click sandy tiles to plant 3 corals.', goal: G => [G.S.stats.planted, 3], reward: 40 },
  { title: 'Frag harvest', text: 'A fully grown coral sparkles. Click it to snip a frag and earn shells. It regrows by itself. Harvest 2.', goal: G => [G.S.stats.harvested, 2], reward: 50 },
  { title: 'Tidy the seabed', text: 'Grey rubble blocks planting. Open Tools, pick Clear rubble and clear 2 patches.', goal: G => [G.S.stats.cleared, 2], reward: 40 },
  { title: 'Power up', text: 'Gadgets need power. Build a Solar buoy from the Gadgets tab.', goal: G => [G.countSys('solar'), 1], reward: 50 },
  { title: 'Eyes on the reef', text: 'Deploy a Reef sensor. It reveals hidden seeps and silty patches and warns you before trouble. Turn on Sensor view to see how well each spot suits a coral.', goal: G => [G.countSys('sensor'), 1], reward: 60 },
  { title: 'Variety pack', text: 'A healthy reef is a diverse reef. Have 4 different coral species growing at once.', goal: G => [G.speciesCount(), 4], reward: 80 },
  { title: 'Starfish patrol', text: 'Crown-of-thorns starfish are munching coral! Click them to pluck them off, or build a Star guard bot. Remove 5.', goal: G => [G.S.stats.starfish - G.S.base.starfish, 5], reward: 100, start: 'stars' },
  { title: 'Keep it cool', text: 'Your sensors forecast a heat wave. Put Chill pumps near heat-sensitive corals and get through it without losing a coral (keep at least 3 alive).', goal: G => [G.S.hm && G.S.hm.ok ? 1 : 0, 1], reward: 120, start: 'heat' },
  { title: 'Frag farm', text: 'Grow a nursery: harvest 25 frags in total.', goal: G => [G.S.stats.harvested, 25], reward: 150 },
  { title: 'Thriving reef', text: 'Grow lots of healthy, varied coral to raise reef health to 60.', goal: G => [G.health, 60], reward: 200 },
  { title: 'Reef paradise', text: 'Reach reef health 90 and the whole ocean comes home.', goal: G => [G.health, 90], reward: 300 },
];

CC.EVENTS = {
  heat: { name: 'Heat wave', dur: 35, bad: 1, warn: 'Sensors detect a marine heat wave on the way', start: 'A heat wave is warming the water! Unprotected corals may bleach.', end: 'The heat wave has passed. Bleached corals will slowly recover.' },
  runoff: { name: 'Runoff plume', dur: 40, bad: 1, warn: 'Sensors detect murky runoff drifting in', start: 'Murky runoff clouds the water and slows growth. Filter gardens keep it clean.', end: 'The water is clear again.' },
  algae: { name: 'Algae bloom', bad: 1, warn: 'Sensors detect a nutrient spike: algae bloom coming', start: 'Fuzzy algae is sprouting! Click algae to scrub it off.' },
  stars: { name: 'Starfish swarm', bad: 1, warn: 'Sensors spot crown-of-thorns starfish nearby', start: 'Crown-of-thorns starfish are crawling in! Click them to pluck them off.' },
  plankton: { name: 'Plankton bloom', dur: 30, warn: 'Sensors detect a plankton bloom drifting this way', start: 'Plankton bloom! Corals grow 50% faster for a while.', end: 'The plankton bloom drifts away.' },
  spawn: { name: 'Coral spawning', warn: 'Sensors predict coral spawning tonight', start: 'Coral spawning night! Every grown coral releases bonus shells.' },
  parrot: { name: 'Parrotfish visit', warn: 'Sensors hear parrotfish crunching nearby', start: 'A gang of parrotfish munches away all the algae!' },
};

CC.STAGES = [[0, 'Barren'], [15, 'Recovering'], [35, 'Budding'], [55, 'Thriving'], [75, 'Flourishing'], [90, 'Paradise']];

'use strict';
// Question bank. Answers are stored by question id:
//   pick   -> option index (number)
//   slider -> 0..100 (number)
//   rank   -> array of option indices, best first
//   free   -> short text
// "you" is shown when answering your own profile, "them" is shown in rounds ({n} = player name).

const DECKS = {
  basics: { name: 'Basics', emoji: '🧬', blurb: 'Everyday habits and tastes' },
  guilty: { name: 'Guilty Pleasures', emoji: '🙈', blurb: 'Things you would rather not admit' },
  hottakes: { name: 'Hot Takes', emoji: '🔥', blurb: 'Opinions that start arguments' },
  hypo: { name: 'What If', emoji: '🪐', blurb: 'Wild hypotheticals' },
  memories: { name: 'Memories', emoji: '📼', blurb: 'Stories and little confessions' },
  hearts: { name: 'Friends and Hearts', emoji: '💞', blurb: 'How you act with people' },
  desi: { name: 'Desi Life', emoji: '🫖', blurb: 'Chai, parents, power cuts and autos' },
  filmi: { name: 'Filmi and Cricket', emoji: '🎬', blurb: 'Bollywood, OTT, IPL and gully cricket' },
  foodie: { name: 'Foodie Wars', emoji: '🍛', blurb: 'Street food, biryani and the great debates' },
  campus: { name: 'School and Hostel', emoji: '🎒', blurb: 'Boards, tuition, mess food, proxy attendance' },
  shaadi: { name: 'Shaadi and Family', emoji: '💍', blurb: 'Weddings, relatives and family drama' },
  online: { name: 'Online Life', emoji: '📱', blurb: 'Reels, group chats, UPI and food apps' },
  hustle: { name: 'Work and Money', emoji: '💼', blurb: 'Salaries, EMIs, side hustles and bills' },
  spicy: { name: 'Spicy', emoji: '🌶️', blurb: 'Bolder questions. Off unless the host switches it on' },
};

const RAW = [
  // ---------- basics ----------
  ['b01', 'basics', 'pick', 'Your go-to comfort food', "{n}'s go-to comfort food", ['Pizza', 'Biryani', 'Ice cream', 'Noodles']],
  ['b02', 'basics', 'pick', 'Morning person or night owl', 'Is {n} a morning person or a night owl', ['Morning person', 'Night owl'], true],
  ['b03', 'basics', 'slider', 'How messy is your room', 'How messy is the room of {n}', ['Spotless', 'Disaster zone']],
  ['b04', 'basics', 'slider', 'How early are you to things', 'How early is {n} to things', ['Always late', '30 min early']],
  ['b05', 'basics', 'pick', 'Your ideal free Sunday', "{n}'s ideal free Sunday", ['Sleep in', 'Gaming', 'Out with friends', 'Binge a show']],
  ['b06', 'basics', 'pick', 'Favorite season', "{n}'s favorite season", ['Summer', 'Monsoon', 'Winter', 'Spring']],
  ['b07', 'basics', 'pick', 'Tea or coffee', 'Tea or coffee for {n}', ['Tea', 'Coffee'], true],
  ['b08', 'basics', 'rank', 'Rank what you would hate to give up for a week (most hated first)', 'Rank what {n} would hate to give up for a week (most hated first)', ['Phone', 'Music', 'Sleep', 'Snacks']],
  ['b09', 'basics', 'slider', 'Do you plan or wing it', 'Does {n} plan or wing it', ['Total wing it', 'Color-coded spreadsheet']],
  ['b10', 'basics', 'pick', 'The first app you open', 'The first app {n} opens', ['Instagram', 'YouTube', 'WhatsApp', 'A game']],
  ['b11', 'basics', 'pick', 'Beach or mountains', 'Beach or mountains for {n}', ['Beach', 'Mountains'], true],
  ['b12', 'basics', 'slider', 'Your spice tolerance', "{n}'s spice tolerance", ['Mild only', 'Fire breather']],
  ['b13', 'basics', 'pick', 'Your phone battery is usually', "{n}'s phone battery is usually", ['Under 20%', 'About half', 'Always full', 'Already dead']],
  ['b14', 'basics', 'pick', 'Text or call', 'Text or call for {n}', ['Text', 'Call'], true],

  // ---------- guilty ----------
  ['g01', 'guilty', 'pick', 'Your guilty pleasure', "{n}'s guilty pleasure", ['Reality TV', 'Cringe reels', 'Junk food at 2 am', 'Rewatching the same show']],
  ['g02', 'guilty', 'slider', 'How chaotic is your browser', "How chaotic is {n}'s browser", ['Calm', 'Tab apocalypse']],
  ['g03', 'guilty', 'pick', 'Your top reason to cancel plans', "{n}'s top reason to cancel plans", ['Too tired', 'Weather', 'Social battery', 'A better offer']],
  ['g04', 'guilty', 'pick', 'Your alarm habit', "{n}'s alarm habit", ['Snooze five times', 'Up on the first ring'], true],
  ['g05', 'guilty', 'rank', 'Rank what you do the most (most first)', 'Rank what {n} does the most (most first)', ['Doomscroll', 'Overthink', 'Procrastinate', 'Impulse shop']],
  ['g06', 'guilty', 'slider', 'How often you leave messages on read', 'How often {n} leaves messages on read', ['Never', 'Constantly']],
  ['g07', 'guilty', 'pick', 'Your worst habit', "{n}'s worst habit", ['Biting nails', 'Being late', 'Interrupting', 'Phone at dinner']],
  ['g08', 'guilty', 'slider', 'How competitive you are at board games', 'How competitive {n} is at board games', ['Totally chill', 'Flips the table']],
  ['g09', 'guilty', 'pick', 'In the shower you', 'In the shower {n}', ['Sing loudly', 'Stay silent'], true],
  ['g10', 'guilty', 'pick', 'Something you secretly love', 'Something {n} secretly loves', ['Cheesy love songs', 'Old cartoons', 'Dramatic serials', 'Cringe pickup lines']],
  ['g11', 'guilty', 'slider', 'How much you talk to yourself out loud', 'How much {n} talks to themself out loud', ['Never', 'Nonstop']],
  ['g12', 'guilty', 'pick', 'Your most used excuse', "{n}'s most used excuse", ['Traffic', 'My phone died', 'I did not see it', 'Stuck in a meeting']],
  ['g13', 'guilty', 'rank', 'Rank your midnight snacks (best first)', "Rank {n}'s midnight snacks (best first)", ['Chips', 'Chocolate', 'Instant noodles', 'Leftovers']],
  ['g14', 'guilty', 'pick', 'When you are busy you', 'When busy, {n}', ['Say so', 'Pretend to be free'], true],

  // ---------- hot takes ----------
  ['h01', 'hottakes', 'pick', 'Pineapple on pizza', 'Pineapple on pizza for {n}', ['Belongs there', 'A crime'], true],
  ['h02', 'hottakes', 'pick', 'Cats or dogs', 'Cats or dogs for {n}', ['Cats', 'Dogs'], true],
  ['h03', 'hottakes', 'pick', 'Window seat or aisle seat', 'Window or aisle for {n}', ['Window', 'Aisle'], true],
  ['h04', 'hottakes', 'pick', 'The best meal of the day', "{n}'s best meal of the day", ['Breakfast', 'Lunch', 'Dinner', 'Midnight snack']],
  ['h05', 'hottakes', 'slider', 'How much you believe in astrology', 'How much {n} believes in astrology', ['Nonsense', 'Checks it daily']],
  ['h06', 'hottakes', 'pick', 'Work from home or office', 'Home or office for {n}', ['Home', 'Office'], true],
  ['h07', 'hottakes', 'pick', 'Your favorite movie genre', "{n}'s favorite movie genre", ['Comedy', 'Thriller', 'Romance', 'Sci-fi']],
  ['h08', 'hottakes', 'slider', 'How much you enjoy being the center of attention', 'How much {n} enjoys being the center of attention', ['Hates it', 'Lives for it']],
  ['h09', 'hottakes', 'pick', 'Sunrise or sunset', 'Sunrise or sunset for {n}', ['Sunrise', 'Sunset'], true],
  ['h10', 'hottakes', 'pick', 'Group photos', 'Group photos for {n}', ['One quick shot', 'Twenty retakes'], true],
  ['h11', 'hottakes', 'pick', 'Planning a trip', 'Planning a trip for {n}', ['Full itinerary', 'Figure it out there'], true],
  ['h12', 'hottakes', 'slider', 'How honest you are about gifts you dislike', 'How honest {n} is about gifts they dislike', ['Fake smile', 'Brutally honest']],
  ['h13', 'hottakes', 'rank', 'Rank what matters in a friend (most first)', 'Rank what matters most to {n} in a friend', ['Humor', 'Loyalty', 'Honesty', 'Kindness']],
  ['h14', 'hottakes', 'pick', 'The most overrated thing', 'The thing {n} finds most overrated', ['Brunch', 'New Year parties', 'Birthdays', 'Weddings']],

  // ---------- what if ----------
  ['w01', 'hypo', 'pick', 'You win a million. First move', 'With a million, {n} first', ['Travels the world', 'Buys a house', 'Saves it', 'Throws a huge party']],
  ['w02', 'hypo', 'pick', 'Your superpower', "{n}'s superpower", ['Teleport', 'Read minds', 'Invisibility', 'Time travel']],
  ['w03', 'hypo', 'pick', 'Live a century in the past or the future', 'Past or future for {n}', ['Past', 'Future'], true],
  ['w04', 'hypo', 'pick', 'Your role in a zombie apocalypse', "{n}'s role in a zombie apocalypse", ['Leader', 'Scavenger', 'The one who hides', 'Comic relief']],
  ['w05', 'hypo', 'pick', 'Stranded on an island, you bring', 'Stranded on an island, {n} brings', ['A phone with no signal', 'Your best friend', 'Endless food', 'A boat']],
  ['w06', 'hypo', 'pick', 'You must give up', '{n} would rather give up', ['Phone for a month', 'Sweets for a year'], true],
  ['w07', 'hypo', 'slider', 'How likely you are to say yes to a trip tonight', 'How likely {n} is to say yes to a trip tonight', ['No way', 'Already packing']],
  ['w08', 'hypo', 'pick', 'A job you would try for a week', 'A job {n} would try for a week', ['Astronaut', 'Chef', 'Rockstar', 'Detective']],
  ['w09', 'hypo', 'rank', 'Rank what you would upgrade first (first at the top)', 'Rank what {n} would upgrade first', ['Phone', 'Wardrobe', 'Bed', 'Kitchen']],
  ['w10', 'hypo', 'pick', 'You would rather know', '{n} would rather know', ['How you die', 'When you die'], true],
  ['w11', 'hypo', 'slider', 'How well you would survive in the wild', 'How well {n} would survive in the wild', ['Day one casualty', 'Bear Grylls']],
  ['w12', 'hypo', 'pick', 'Instant fluency in', '{n} would take instant fluency in', ['Any language', 'Any instrument', 'Any sport', 'Any cuisine']],
  ['w13', 'hypo', 'pick', 'Fight one', '{n} would fight', ['Horse-sized duck', 'Hundred duck-sized horses'], true],
  ['w14', 'hypo', 'pick', 'Your pet of choice', "{n}'s pet of choice", ['Dragon', 'Dog', 'Octopus', 'Sloth']],

  // ---------- memories ----------
  ['m01', 'memories', 'free', 'Your most embarrassing moment, in one sentence', 'Most embarrassing moment'],
  ['m02', 'memories', 'free', 'Your first thought when you wake up', 'First thought on waking up'],
  ['m03', 'memories', 'free', 'A weird fear you have', 'A weird fear'],
  ['m04', 'memories', 'free', 'The best meal you ever had, and where', 'Best meal ever'],
  ['m05', 'memories', 'free', 'The worst gift you ever got', 'Worst gift ever'],
  ['m06', 'memories', 'free', 'A lie you told as a kid', 'A childhood lie'],
  ['m07', 'memories', 'free', 'Something you are secretly proud of', 'Something secretly proud of'],
  ['m08', 'memories', 'free', 'A song that always gets you hyped', 'A song that gets them hyped'],
  ['m09', 'memories', 'free', 'Your most useless talent', 'Most useless talent'],
  ['m10', 'memories', 'free', 'Something you changed your mind about', 'Something they changed their mind about'],
  ['m11', 'memories', 'pick', 'Your childhood hobby', "{n}'s childhood hobby", ['Sports', 'Drawing', 'Video games', 'Collecting things']],
  ['m12', 'memories', 'pick', 'At school you were', 'At school {n} was', ["Teacher's pet", 'Class clown', 'Back-bencher', 'Quiet genius']],
  ['m13', 'memories', 'slider', 'How cringe was your teenage self', 'How cringe was teenage {n}', ['Peak cool', 'Pure cringe']],

  // ---------- friends and hearts ----------
  ['r01', 'hearts', 'pick', 'Your love language', "{n}'s love language", ['Kind words', 'Quality time', 'Gifts', 'Acts of service']],
  ['r02', 'hearts', 'slider', 'How quickly you trust new people', 'How quickly {n} trusts new people', ['Never', 'Instantly']],
  ['r03', 'hearts', 'pick', 'In the group chat you are the', 'In the group chat {n} is the', ['Meme sender', 'Silent reader', 'Planner', 'Voice-note person']],
  ['r04', 'hearts', 'pick', 'When a friend is sad you', 'When a friend is sad, {n}', ['Gives advice', 'Listens', 'Cracks jokes', 'Takes them out to eat']],
  ['r05', 'hearts', 'pick', 'A surprise party for you', 'A surprise party for {n} would be', ['Loved', 'Dreaded'], true],
  ['r06', 'hearts', 'slider', 'How easily you forgive', 'How easily {n} forgives', ['Grudge for life', 'Instantly']],
  ['r07', 'hearts', 'pick', 'In an argument you', 'In an argument {n}', ['Stay calm', 'Get loud', 'Go silent', 'Leave the room']],
  ['r08', 'hearts', 'slider', 'How sentimental you are', 'How sentimental {n} is', ['Heartless', 'Keeps every ticket']],
  ['r09', 'hearts', 'pick', 'Making up after a fight', 'Making up after a fight, {n}', ['Texts first', 'Waits for the other'], true],
  ['r10', 'hearts', 'pick', 'Your friends call you', 'Friends call {n}', ['The planner', 'The funny one', 'The reliable one', 'The wild one']],
  ['r11', 'hearts', 'rank', 'Rank what matters in a partner (most first)', 'Rank what matters most to {n} in a partner', ['Humor', 'Ambition', 'Kindness', 'Looks']],
  ['r12', 'hearts', 'slider', 'How jealous you get', 'How jealous {n} gets', ['Never', 'Green monster']],

  // ---------- spicy ----------
  ['s01', 'spicy', 'slider', 'How good a liar you are', 'How good a liar {n} is', ['Terrible', 'Pathological']],
  ['s02', 'spicy', 'pick', 'Your biggest ick', "{n}'s biggest ick", ['Loud chewing', 'Bad texting', 'Rude to waiters', 'Fake nice']],
  ['s03', 'spicy', 'pick', 'You would rather', '{n} would rather', ['Read their crush’s chats', 'Have the crush read theirs'], true],
  ['s04', 'spicy', 'slider', 'How well you keep secrets', 'How well {n} keeps secrets', ['Spills instantly', 'A vault']],
  ['s05', 'spicy', 'pick', 'Have you ever ghosted someone', 'Has {n} ever ghosted someone', ['Yes', 'No'], true],
  ['s06', 'spicy', 'pick', 'You are most likely to cry at', '{n} is most likely to cry at', ['Movies', 'Weddings', 'Sad songs', 'Never cry']],
  ['s07', 'spicy', 'pick', 'Bigger dealbreaker', 'The bigger dealbreaker for {n}', ['Bad hygiene', 'No ambition'], true],
  ['s08', 'spicy', 'slider', 'How often you check someone’s profile in secret', 'How often {n} checks someone’s profile in secret', ['Never', 'Daily']],
  ['s09', 'spicy', 'pick', 'Your ideal date night', "{n}'s ideal date night", ['Cozy movie at home', 'Fancy dinner', 'Adventure', 'Cooking together']],
  ['s10', 'spicy', 'pick', 'You would rather be', '{n} would rather be', ['Famous and disliked', 'Unknown and loved'], true],
  ['s11', 'spicy', 'slider', 'How flirty you are with strangers', 'How flirty {n} is with strangers', ['Not at all', 'Shamelessly']],
  ['s12', 'spicy', 'free', 'A secret you have never told this group', 'A secret never told to the group'],
  ['s13', 'spicy', 'free', 'Your most chaotic night out, in one sentence', 'Most chaotic night out'],
].concat(
  require('./bank/extra'),
  require('./bank/spicy2'),
  require('./bank/desi'),
  require('./bank/filmi'),
  require('./bank/foodie'),
  require('./bank/campus'),
  require('./bank/shaadi'),
  require('./bank/online'),
  require('./bank/hustle'),
);

// Profile-free prompt banks. Tag "spicy" prompts only appear when the Spicy deck is switched on.
const LIKELY = require('./bank/likely').map(([id, tag, text]) => ({ id, tag, text }));
const NEVER = require('./bank/never').map(([id, tag, text]) => ({ id, tag, text }));
const LIKELY_BY_ID = Object.fromEntries(LIKELY.map((x) => [x.id, x]));
const NEVER_BY_ID = Object.fromEntries(NEVER.map((x) => [x.id, x]));

const QUESTIONS = RAW.map((r) => {
  const [id, deck, kind, you, them, extra, pair] = r;
  const q = { id, deck, kind, you, them };
  if (kind === 'pick' || kind === 'rank') q.options = extra;
  if (kind === 'slider') { q.lo = extra[0]; q.hi = extra[1]; }
  if (pair) q.pair = true;
  return q;
});

const BY_ID = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

const TRAITS = [
  { k: 'funny', name: 'Funny', emoji: '😂', lo: 'Serious', hi: 'Hilarious' },
  { k: 'chaotic', name: 'Chaotic', emoji: '🌪️', lo: 'Orderly', hi: 'Pure chaos' },
  { k: 'loyal', name: 'Loyal', emoji: '🛡️', lo: 'Flaky', hi: 'Ride or die' },
  { k: 'lazy', name: 'Lazy', emoji: '🛋️', lo: 'Always moving', hi: 'Professional couch potato' },
  { k: 'generous', name: 'Generous', emoji: '🎁', lo: 'Keeps it all', hi: 'Gives everything' },
  { k: 'stubborn', name: 'Stubborn', emoji: '🪨', lo: 'Easily swayed', hi: 'Immovable' },
  { k: 'romantic', name: 'Romantic', emoji: '🌹', lo: 'Not at all', hi: 'Hopeless' },
  { k: 'brave', name: 'Brave', emoji: '🦁', lo: 'Scaredy cat', hi: 'Fearless' },
  { k: 'dramatic', name: 'Dramatic', emoji: '🎭', lo: 'Very chill', hi: 'Full filmy drama' },
  { k: 'foodie', name: 'Foodie', emoji: '🍛', lo: 'Eats to live', hi: 'Lives to eat' },
  { k: 'jugaadu', name: 'Resourceful', emoji: '🔧', lo: 'Gives up fast', hi: 'Jugaad genius' },
  { k: 'sarcastic', name: 'Sarcastic', emoji: '🙃', lo: 'Always sincere', hi: 'Sarcasm is a language' },
  { k: 'gossip', name: 'Gossip', emoji: '🗣️', lo: 'A vault', hi: 'Spills everything' },
  { k: 'punctual', name: 'Punctual', emoji: '⏰', lo: 'Always late', hi: 'Always early' },
];
const TRAIT_BY_KEY = Object.fromEntries(TRAITS.map((t) => [t.k, t]));

// Order in which profile cards are offered. Kinds are mixed (pick, slider, ranking, free text) and decks are
// rotated, so everyone answers the same early questions and every round type is available quickly.
function profileOrder(enabledDecks) {
  const decks = Object.keys(DECKS).filter((d) => enabledDecks.includes(d));
  const queues = {};
  let total = 0;
  for (const d of decks) {
    queues[d] = { pick: [], slider: [], rank: [], free: [] };
    for (const q of QUESTIONS) if (q.deck === d) { queues[d][q.kind].push(q.id); total++; }
  }
  const pattern = ['pick', 'pick', 'slider', 'rank', 'pick', 'free', 'slider', 'pick', 'rank', 'slider'];
  const out = [];
  let di = 0;
  for (let step = 0; out.length < total && step < 5000; step++) {
    const kind = pattern[step % pattern.length];
    for (let t = 0; t < decks.length; t++) {
      const d = decks[(di + t) % decks.length];
      if (queues[d][kind].length) { out.push(queues[d][kind].shift()); di = (di + t + 1) % decks.length; break; }
    }
  }
  return out;
}

const DAILY_POOL = QUESTIONS.filter((q) => q.deck !== 'spicy' && (q.kind === 'pick' || q.kind === 'slider'));


// Validate an answer value for a question. Returns the cleaned value or undefined.
function validAnswer(q, v) {
  if (!q) return undefined;
  if (q.kind === 'pick') { v = Number(v); return Number.isInteger(v) && v >= 0 && v < q.options.length ? v : undefined; }
  if (q.kind === 'slider') { v = Number(v); return v >= 0 && v <= 100 ? Math.round(v) : undefined; }
  if (q.kind === 'rank') {
    if (!Array.isArray(v) || v.length !== q.options.length) return undefined;
    const a = v.map(Number);
    return new Set(a).size === a.length && a.every((x) => Number.isInteger(x) && x >= 0 && x < a.length) ? a : undefined;
  }
  if (q.kind === 'free') { const s = String(v || '').replace(/[<>]/g, '').trim().slice(0, 140); return s.length ? s : undefined; }
  return undefined;
}

// Store an answer on a member, keeping the last few older answers for the throwback tab.
function setAnswer(M, q, v) {
  const old = M.answers[q.id];
  if (old && JSON.stringify(old.v) !== JSON.stringify(v)) { old.prev = (old.prev || []).concat([{ v: old.v, ts: old.ts }]).slice(-5); old.v = v; old.ts = Date.now(); }
  else if (!old) M.answers[q.id] = { v, ts: Date.now(), prev: [] };
  else old.ts = Date.now();
}

module.exports = { validAnswer, setAnswer, DECKS, QUESTIONS, BY_ID, TRAITS, TRAIT_BY_KEY, profileOrder, DAILY_POOL, LIKELY, NEVER, LIKELY_BY_ID, NEVER_BY_ID };

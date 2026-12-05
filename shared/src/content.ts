/** Static game content: menus, books, campus events, emotes. */

export type ItemIcon = 'chai' | 'coffee' | 'glass' | 'samosa' | 'bowl' | 'plate' | 'packet' | 'bar' | 'can' | 'bun' | 'water' | 'cola' | 'cigarette' | 'book';

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  icon: ItemIcon;
  verb: 'eat' | 'drink' | 'smoke';
}

export type Consumable = Pick<MenuItem, 'id' | 'name' | 'icon'> & { verb: 'eat' | 'drink' };
export type ConsumableLabel = Pick<Consumable, 'name' | 'verb'>;

export const TEMPLE_DONATION_AMOUNTS = [5, 10, 20, 50] as const;
export const TEMPLE_OFFERING_BALANCE = 100;

export const MENUS: Record<string, { title: string; items: MenuItem[] }> = {
  chillpoint: {
    title: 'Chill Point',
    items: [
      { id: 'coke', name: 'Coke', price: 30, icon: 'cola', verb: 'drink' },
      { id: 'cigarette', name: 'Cigarette', price: 20, icon: 'cigarette', verb: 'smoke' },
    ],
  },
  nescafe: {
    title: 'Nescafé',
    items: [
      { id: 'hotcoffee', name: 'Hot Coffee', price: 30, icon: 'coffee', verb: 'drink' },
      { id: 'coldcoffee', name: 'Cold Coffee', price: 50, icon: 'glass', verb: 'drink' },
      { id: 'maggi', name: 'Masala Maggi', price: 40, icon: 'bowl', verb: 'eat' },
    ],
  },
  canteen: {
    title: 'Main Canteen',
    items: [
      { id: 'chai', name: 'Cutting Chai', price: 10, icon: 'chai', verb: 'drink' },
      { id: 'samosa', name: 'Samosa (2 pc)', price: 20, icon: 'samosa', verb: 'eat' },
      { id: 'maggi', name: 'Masala Maggi', price: 40, icon: 'bowl', verb: 'eat' },
      { id: 'chole', name: 'Chole Bhature', price: 50, icon: 'plate', verb: 'eat' },
      { id: 'rajma', name: 'Rajma Chawal', price: 60, icon: 'plate', verb: 'eat' },
      { id: 'coldcoffee', name: 'Cold Coffee', price: 50, icon: 'glass', verb: 'drink' },
      { id: 'patty', name: 'Veg Patty', price: 20, icon: 'bun', verb: 'eat' },
    ],
  },
  tapri: {
    title: 'Chai Tapri',
    items: [
      { id: 'chai', name: 'Adrak Chai', price: 12, icon: 'chai', verb: 'drink' },
      { id: 'bunmaska', name: 'Bun Maska', price: 25, icon: 'bun', verb: 'eat' },
      { id: 'pakora', name: 'Bread Pakora', price: 20, icon: 'samosa', verb: 'eat' },
      { id: 'coffee', name: 'Hot Coffee', price: 20, icon: 'coffee', verb: 'drink' },
    ],
  },
  mess: {
    title: 'Hostel Mess',
    items: [
      { id: 'thali', name: 'Veg Thali', price: 0, icon: 'plate', verb: 'eat' },
      { id: 'paratha', name: 'Aloo Paratha', price: 0, icon: 'plate', verb: 'eat' },
      { id: 'lassi', name: 'Sweet Lassi', price: 20, icon: 'glass', verb: 'drink' },
    ],
  },
  coffee: {
    title: 'Coffee Machine',
    items: [
      { id: 'espresso', name: 'Coffee', price: 20, icon: 'coffee', verb: 'drink' },
      { id: 'hotchoc', name: 'Hot Chocolate', price: 30, icon: 'coffee', verb: 'drink' },
      { id: 'tea', name: 'Machine Tea', price: 15, icon: 'chai', verb: 'drink' },
    ],
  },
  dairy: {
    title: 'Mother Dairy',
    items: [
      { id: 'milk', name: 'Flavoured Milk', price: 30, icon: 'glass', verb: 'drink' },
      { id: 'lassi', name: 'Lassi', price: 25, icon: 'glass', verb: 'drink' },
      { id: 'icecream', name: 'Ice Cream Cup', price: 30, icon: 'bowl', verb: 'eat' },
      { id: 'chaach', name: 'Chaach', price: 15, icon: 'glass', verb: 'drink' },
    ],
  },
  safal: {
    title: 'Safal',
    items: [
      { id: 'banana', name: 'Bananas', price: 30, icon: 'bun', verb: 'eat' },
      { id: 'apple', name: 'Apple', price: 25, icon: 'bun', verb: 'eat' },
      { id: 'juice', name: 'Fruit Juice', price: 40, icon: 'glass', verb: 'drink' },
    ],
  },
  vending: {
    title: 'Vending Machine',
    items: [
      { id: 'chips', name: 'Masala Chips', price: 20, icon: 'packet', verb: 'eat' },
      { id: 'choco', name: 'Chocolate Bar', price: 40, icon: 'bar', verb: 'eat' },
      { id: 'soda', name: 'Lemon Soda', price: 40, icon: 'can', verb: 'drink' },
      { id: 'water', name: 'Water Bottle', price: 20, icon: 'water', verb: 'drink' },
    ],
  },
};

export function findMenuItem(menuId: string, itemId: string) {
  return MENUS[menuId]?.items.find((i) => i.id === itemId) ?? null;
}

export const BOOKS = [
  'Engineering Mathematics III — someone has highlighted every single line.',
  'Data Structures & Algorithms — a sticky note says "revise graphs!!"',
  'Signals and Systems — the spine is cracked at Chapter 4.',
  'Digital Electronics — handwritten notes fall out of it.',
  'Previous Year Question Papers (2015–2025) — the most issued book on campus.',
  'Thermodynamics — pristine. Nobody has opened it.',
  'Operating Systems Concepts — a dinosaur is on the cover.',
  'Microprocessors & Interfacing — smells like old paper and panic.',
  'Introduction to Machine Learning — the waiting list is 14 people long.',
  'A novel someone hid behind the reference section. Nice.',
];

export const COMPUTER_LINES = [
  '> Accepted ✓  — Daily coding problem solved in 23 minutes.',
  '> Time Limit Exceeded on test 37. Classic.',
  '> 47 unread messages in the batch group. All memes.',
  '> Checking attendance portal... 74.6%. Uh oh.',
  '> Compiling... 1 warning, 0 errors. Good enough.',
  '> Registration for Innovision is open!',
  '> git commit -m "final final FINAL version"',
];

export const ATM_LINES = [
  'Balance: ₹420. Mess refund still "under process".',
  'Cash dispensed: ₹200. That is 20 cutting chais.',
  'This ATM is out of cash. As is tradition.',
  'Transaction successful. Your bank sends a mini statement and a sigh.',
];

export interface CampusEventDef {
  id: string;
  title: string;
  where: string;
  /** Key into the campus LANDMARKS table (resolved to tile coords by the server). */
  anchor: string;
}

export const CAMPUS_EVENTS = [
  { id: 'openmic', title: 'Open mic night', where: 'Mini Auditorium', anchor: 'miniaud' },
  { id: 'football', title: 'Friendly football match', where: 'Football ground, Sports Complex', anchor: 'field' },
  { id: 'hackathon', title: 'Mini hackathon', where: 'APJ-1, APJ Abdul Kalam LT Complex', anchor: 'apj' },
  { id: 'chai', title: 'Chai pe charcha', where: "Students' Centre", anchor: 'canteen' },
  { id: 'rehearsal', title: 'Moksha dance rehearsal', where: 'Moksha Ground', anchor: 'moksha' },
  { id: 'study', title: 'Silent study hour', where: 'Central Library', anchor: 'library' },
  { id: 'lassi', title: 'Lassi break', where: 'Mother Dairy', anchor: 'dairy' },
  { id: 'quiz', title: 'Quiz club pop-up', where: 'Central Fountain', anchor: 'fountain' },
  { id: 'placement', title: 'Placement prep session', where: 'Training & Placement', anchor: 'tnp' },
] as const satisfies readonly CampusEventDef[];

export const EMOTES = ['wave', 'heart', 'laugh', 'wow', 'question', 'music', 'sleep', 'thumbs', 'angry'] as const;
export type Emote = (typeof EMOTES)[number];

export const SEED_NOTICES = [
  'Mid-semester exams start Monday. Check the exam schedule on the university portal.',
  'Library stays open till 10 PM during exam week.',
  'Fest auditions at the Open Air Theatre this Friday, 5 PM. All years welcome!',
  'Placement talk in the APJ Seminar Hall, Thursday 3 PM. Formal dress.',
  'Lost: black water bottle with stickers near Block 3. Contact hostel desk.',
];

// ------------------------------------------------------------------ NPCs

export const NPC_NAMES = [
  'Aarav', 'Ishita', 'Kabir', 'Ananya', 'Rohan', 'Meera', 'Vivaan', 'Diya', 'Arjun', 'Sneha', 'Kunal', 'Tanvi',
  'Aditya', 'Riya', 'Siddharth', 'Pooja', 'Harsh', 'Nisha', 'Yash', 'Kavya', 'Dev', 'Simran', 'Pranav', 'Aisha',
  'Manav', 'Ira', 'Rahul', 'Neha', 'Varun', 'Sana', 'Karan', 'Zoya',
];

export const NPC_CHATTER = [
  'Anyone have the DSA notes from last week?',
  'Mess food was actually good today. Suspicious.',
  'Moksha prep starts next week!',
  'Placement season is giving me anxiety.',
  'Chai at Mother Dairy after class?',
  'The library is packed today.',
  "Who's playing football at 5?",
  'Wi-Fi is down in the hostel again...',
  'Lab record due tomorrow. Send help.',
  'I swear this campus gets bigger every semester.',
  'Has anyone seen my ID card?',
  'Attendance: 74.9%. I live dangerously.',
  'The fountain looks nice when they turn it on.',
  'Mid-sems in two weeks. No stress. (stress)',
];

export const NPC_GREETINGS = ['Hey {name}!', 'Hi {name}, kaise ho?', 'Yo {name}!', 'Oh hey {name}', 'Namaste {name}!', '{name}! Long time.'];

export const NPC_REPLIES = ['Hi!', 'Hey hey!', 'Hello! Going to class?', 'Hi! Chai later?', 'Heyyy', 'Namaste!'];

export const NPC_QUESTION_REPLIES = [
  'No idea, ask at the Admin Block.',
  'Hmm, check the notice board?',
  'I think the library has it.',
  'Ask a senior, they know everything.',
  "Not sure — I'm new here too!",
];

export const NPC_INDOOR_LINES: Record<string, string[]> = {
  library: ['Shhh...', '*turns page*', 'Only 300 pages left.'],
  canteen: ['This maggi is elite.', 'One more chai, bhaiya!', 'Who took my samosa?'],
  lab: ['It compiled on the first try?!', 'Merge conflict again...', 'Stack Overflow is down, we are doomed.'],
  hostel: ['Who is on the TV remote?', 'Carrom tournament tonight!', 'Lights out at 11, remember.'],
  design: ['Is this kerning okay?', 'Jury is tomorrow and my model is still glue.', 'Can we try it in a warmer palette?', 'Pushing pixels since 9 AM.'],
  sports: ['Next game is mine!', 'Good rally!', 'My wrist hurts lol'],
  classroom: ['*yawns*', 'Is this on the exam?', 'Proxy attendance pls'],
};

/* ---------------------------------------------------------------- Kalki
 * Kalki: a grumpy old man who walks the campus and does NOT like people
 * hanging around him. Get close and he chases you, waving his finger.
 */
export const KALKI_MUTTER = [
  'Hmph. In my day this was all fields.',
  'Phone, phone, phone. Nobody looks up any more.',
  'Who parked that scooter there? Hmph.',
  'Back in 1983 we walked to class in the rain. Uphill.',
  'Chai used to cost 50 paise. Fifty!',
];
export const KALKI_WARN = ['Oye! What are you circling me for?', 'Ae! Kya ghoor rahe ho?', 'Stop hovering around me, beta!', 'Do I look like a monument to you?'];
export const KALKI_SHOUTS = ['RUKO! Ruko zara!', 'Come back here, you rascal!', 'I will tell your HOD!', "Don't you run from me!", 'ARRE! Aaj kal ke bacche!', 'Which year are you?! Which branch?!'];
export const KALKI_CAUGHT = [
  'Gotcha! Now listen: respect your elders. And attend your classes!',
  'Caught you! 75% attendance, do you even have it?',
  'Hah! Old legs, still faster. Now go study, beta.',
  'Caught! In my day we stood up when a senior walked past.',
];
export const KALKI_GIVE_UP = ['*wheeze* ...fine, run away! I will remember your face!', 'Hmph. Too fast. Aaj kal ke bacche...', '*panting* Next time, rascal. Next time.'];
export const KALKI_REPLIES = ['Don\'t "hi" me. Go to class.', 'Hmph.', 'Kya chahiye? Speak up!', 'Young people talk too much.'];

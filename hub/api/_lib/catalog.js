// Edit prices here. amount in cents. credits = sessions added to the family's balance.
// `price` = live Stripe Price ID (created in the HandsFree Soccer Stripe account). If you change an
// amount, create a new price in Stripe and paste its ID here, or remove `price` to use the amount below.
// Set STRIPE_USE_PRICE_IDS=false (e.g. when testing with sk_test_ keys) to ignore the live price IDs.
export const PACKAGES = {
  drop:    { name: 'Drop-in Session', amount: 4000, credits: 1, price: 'price_1UQw12GdqWMf0eKDNkrmf0J0' },
  p4:      { name: '4-Session Pack', amount: 15000, credits: 4, price: 'price_1UQw13GdqWMf0eKDg35ltyHD' },
  p8:      { name: '8-Session Pack', amount: 25000, credits: 8, price: 'price_1UQw14GdqWMf0eKDfKXUAZBp' },
  private: { name: '1-on-1 Session', amount: 5000, credits: 1, private: true, price: 'price_1USO5DGdqWMf0eKDYB0DMAGO' },
  // Speed & Agility (speed, agility & quickness work — no ball-skill credits used)
  speed:     { name: 'Speed & Agility Session', amount: 2000, credits: 1, speed: true },
  speedteam: { name: 'Speed & Agility — Full Group', amount: 15000, credits: 0, speed: true, team: true },
};
// Which credit balance a session kind / package uses: 'private' | 'speed' | 'group'
export const poolOf = (kind) => (kind === 'private' ? 'private' : kind === 'speed' ? 'speed' : 'group');
export const pkgPool = (p) => (p?.private ? 'private' : p?.speed ? 'speed' : 'group');
export const POOL_PKG = { private: 'private', speed: 'speed', group: 'drop' };
export const POOL_LABEL = { private: '1-on-1 ', speed: 'Speed & Agility ', group: '' };
export const KINDS = { group: 'Small group', homeschool: 'Homeschool', speed: 'Speed & Agility', private: '1-on-1' };
export const AGES = ['5-7', '8-10', '11-14', 'all'];
export const ageGroupFor = (age) => (age <= 7 ? '5-7' : age <= 10 ? '8-10' : '11-14');
export const SPEED_CAP = 8;
export const capFor = (age, kind) => (kind === 'private' ? 1 : kind === 'speed' ? SPEED_CAP : age === '5-7' ? 4 : 5);
export const fitsAge = (playerAge, group) => group === 'all' || ageGroupFor(playerAge) === group;
export const normPhone = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d.length === 10 ? d : null; };
export const money = (c) => '$' + (c / 100).toFixed(c % 100 ? 2 : 0);
export const t12 = (t) => { let [h, m] = t.split(':'); h = +h; return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; };
export const dl = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
// Training locations. Every session has one (default: the indoor facility).
export const LOCATIONS = {
  facility: { name: 'HandsFree Soccer indoor facility', short: 'Indoor facility (McKinney)', addr: '3342 FM 1827 Ste 3D, McKinney, TX 75071', map: 'https://maps.google.com/?q=3342+FM+1827,+McKinney,+TX+75071' },
  celebration: { name: 'Celebration Park', short: 'Celebration Park (Allen)', addr: '701 Angel Pkwy, Allen, TX 75002', map: 'https://maps.google.com/?q=Celebration+Park,+701+Angel+Pkwy,+Allen,+TX+75002' },
};
export const locOf = (k) => LOCATIONS[k] || LOCATIONS.facility;
export const where = (k) => { const l = locOf(k); return `${l.name}, ${l.addr}`; };

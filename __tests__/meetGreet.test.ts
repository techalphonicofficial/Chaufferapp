import { signFontSize } from '../src/screen/NameSignScreen';
import { meetGreetOf } from '../src/screen/MeetGreetCard';

const job = {
  meetGreet: false,
  nameSign: null as string | null,
  notes: null as string | null,
  pickup: { address: 'Waterloo International Airport', lat: 43, lng: -80 },
  passenger: { name: 'Anna Lee', phone: null },
};

test('a booked Meet & Greet shows its sign, or else the passenger', () => {
  expect(meetGreetOf({ ...job, meetGreet: true, nameSign: 'Mr Khan' })).toEqual(
    { sign: 'Mr Khan', isRequest: false },
  );
  expect(meetGreetOf({ ...job, meetGreet: true })?.sign).toBe('Anna Lee');
});

test('a request in the note counts only where the ride starts at an airport', () => {
  const notes =
    'Meet & Greet requested ($65.00 not charged yet), name sign: Mr Khan\nGate 5';
  expect(meetGreetOf({ ...job, notes })).toEqual({
    sign: 'Mr Khan',
    isRequest: true,
  });
  expect(
    meetGreetOf({ ...job, notes, pickup: { ...job.pickup, address: 'Home' } }),
  ).toBeNull();
  expect(meetGreetOf({ ...job, notes: 'Gate 5' })).toBeNull();
});

test('the full screen name is as big as fits, words never break', () => {
  const short = signFontSize('Anna Lee', 700, 270);
  const long = signFontSize('Alexandria Montgomery-Featherstone', 700, 270);
  expect(short).toBeGreaterThan(100);
  expect(long).toBeLessThan(short);
  expect(long * 0.72 * 'Montgomery-Featherstone'.length).toBeLessThanOrEqual(
    700,
  );
});

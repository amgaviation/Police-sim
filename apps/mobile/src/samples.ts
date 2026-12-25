import type { SamplePerson } from './ui/drawings/portrait';

// Invented people and jobs. Each screen reads from here until its data is wired up:
// see the checklist in docs/PLAN.md. Nothing here is a real person.
export interface Worker {
  id: SamplePerson;
  name: string;
  does: string;
  rating: string;
  jobs: number;
  away: string;
  free: string;
}

export const workers: readonly Worker[] = [
  {
    id: 'dana',
    name: 'Dana W.',
    does: 'Yards and snow',
    rating: '4.9',
    jobs: 212,
    away: '1.2 mi',
    free: 'Free now',
  },
  {
    id: 'theo',
    name: 'Theo B.',
    does: 'Handyman, mounting',
    rating: '4.8',
    jobs: 96,
    away: '0.8 mi',
    free: 'Free at 3',
  },
  {
    id: 'ruth',
    name: 'Ruth K.',
    does: 'Pets, house-sitting',
    rating: '5.0',
    jobs: 41,
    away: '0.4 mi',
    free: 'Free now',
  },
];

export const slots = [
  { day: 'Today', time: '4:00', spoken: 'today at 4:00' },
  { day: 'Sat', time: '9:00', spoken: 'Saturday at 9:00' },
  { day: 'Sat', time: '11:30', spoken: 'Saturday at 11:30' },
  { day: 'Sun', time: '1:00', spoken: 'Sunday at 1:00' },
] as const;

export const rates = [
  { service: 'Mowing', price: '$45 a visit' },
  { service: 'Leaf cleanup', price: '$38 an hour' },
  { service: 'Snow, up to two cars', price: '$55 a visit' },
] as const;

export const days = [
  { day: 'Fri', date: '14' },
  { day: 'Sat', date: '15' },
  { day: 'Sun', date: '16' },
  { day: 'Mon', date: '17' },
] as const;

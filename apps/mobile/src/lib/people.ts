import { ask } from './ask';
import { useLoad } from './load';

/** Someone this member saved, or who finished a job for them. */
export interface Known {
  worker_id: string;
  name: string;
  stars: number | null;
  reviews: number;
  saved: boolean;
  taking_work: boolean;
  last_service: string | null;
  last_title: string | null;
}
export const usePeople = (me: string | null) =>
  useLoad<Known[]>(me && `people:mine:${me}`, () => ask('my_people'));

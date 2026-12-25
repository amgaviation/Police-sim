import type { Question } from '@illdoit/shared';
import { rows } from './ask';
import { backend } from './backend';
import { useLoad } from './load';

export interface ServiceInfo {
  id: string;
  name: string;
  tier: number;
  pricing: string[];
  questions: Question[];
  photos: string[];
  category: string | null;
  /** The kinds of weather that can call for it. */
  weather: Weather[];
}
export type Weather = 'snow' | 'rain' | 'wind' | 'freeze';

/** Null when the service is not on offer. */
export function useService(id: string | null) {
  return useLoad<ServiceInfo | null>(id && `service:${id}`, async () => {
    const { data, error } = await backend
      .from('services')
      .select(
        'id, name, tier, pricing, questions, photos, category:category_id, categories(weather)',
      )
      .eq('id', id ?? '')
      .maybeSingle();
    if (error) throw error;
    return (data && { ...data, weather: data.categories.weather }) as ServiceInfo | null;
  });
}

export interface Settings {
  customer_fee_cents: number;
  commission_bps: number;
  auto_release_hours: number;
  dispute_window_hours: number;
  address_reveal_hours: number;
  no_show_minutes: number;
  review_reveal_days: number;
  late_cancel_hours: number;
  late_cancel_fee_bps: number;
  no_show_fee_bps: number;
  cancel_fee_max_cents: number;
  tip_max_cents: number;
  tip_days: number;
  new_worker_jobs: number;
  new_worker_hold_hours: number;
  payout_change_hold_hours: number;
  free_history_days: number;
  deletion_wait_days: number;
  now_hours: number;
  visit_skip_hours: number;
  plan_ahead_days: number;
  storm_off_percent: number;
  referral_reward_cents: number;
  referral_most: number;
  commission_pro_bps: number;
  pro_monthly_cents: number;
}
/** The amounts and times an admin can change. */
export function useSettings() {
  return useLoad<Settings>('settings', async () => {
    const found = await rows(backend.from('settings').select('key, value'));
    return Object.fromEntries(found.map((s) => [s.key, Number(s.value)])) as unknown as Settings;
  });
}

export interface FoundWorker {
  worker_id: string;
  name: string;
  about: string | null;
  miles: number;
  stars: number | null;
  reviews: number;
  jobs_done: number;
  does: string[];
  pricing: string | null;
  rate_cents: number | null;
  instant_book: boolean;
}

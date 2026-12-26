import Link from 'next/link';
import { may, read, type Person } from '@/lib/staff';
import { moment, plain, reviewRules } from '@/lib/words';
import { Items, JobLink, Who } from '@/ui/bits';
import { Change, Why, Pick } from '@/ui/form';

interface Concern {
  id: number;
  at: string;
  kind: string;
  urgent: boolean;
  detail: string | null;
  member: Person | null;
  job: string | null;
  job_title: string | null;
  item: string | null;
  video: boolean;
  closed_at: string | null;
  closed_by: string | null;
  note: string | null;
  report: {
    kind: string;
    about: string;
    item: string | null;
    note: string | null;
    from: Person | null;
    said: string | null;
    photo: string | null;
  } | null;
}
const kinds: Record<string, string> = {
  report: 'Report',
  photo_check: 'Photo or video to judge',
  abusive_message: 'Abusive message, not sent',
  no_show_claims: 'Often reported as not there',
  address_drops: 'Drops jobs after seeing the address',
  unpaid: 'Finished work not paid for',
  same_person: 'May have another account',
  different_person: 'A check matched someone else',
  came_back: 'May have come back',
  same_bank: 'Shares a bank account',
  far_start: 'Started from far away',
  weather_down: 'No fresh forecast',
  review_words: 'Review to read',
};

export default async function ConcernsPage({
  searchParams,
}: {
  searchParams: Promise<{ closed?: string }>;
}) {
  const closed = (await searchParams).closed === 'yes';
  const [concerns, trust] = [
    await read<Concern[]>('staff_concerns', { closed }),
    await may('trust'),
  ];
  return (
    <section>
      <div className="head">
        <h1>Concerns</h1>
        <Link href={closed ? '/admin/concerns' : '/admin/concerns?closed=yes'}>
          {closed ? 'See open ones' : 'See closed ones'}
        </Link>
      </div>
      <Items of={concerns} none={closed ? 'None closed yet.' : 'Nothing to look at.'}>
        {(c) => (
          <>
            <div className="head">
              <h3>
                {c.urgent ? <span className="problem">Urgent: </span> : null}
                {c.report
                  ? `${plain(c.report.kind)}, about a ${c.report.about}`
                  : (kinds[c.kind] ?? plain(c.kind))}
              </h3>
              <span className="muted">{moment(c.at)}</span>
            </div>
            <p>
              About <Who person={c.member} />
              {c.job ? (
                <>
                  {' '}
                  on <JobLink id={c.job}>{c.job_title ?? 'a job'}</JobLink>
                </>
              ) : null}
              {c.report ? (
                <>
                  , sent by <Who person={c.report.from} />
                </>
              ) : null}
            </p>
            {c.detail && !c.report ? <p className="said">{c.detail}</p> : null}
            {c.report?.said ? <p className="said">{c.report.said}</p> : null}
            {c.report?.note ? <p className="said">They wrote: {c.report.note}</p> : null}
            {trust && !closed && c.item && (c.kind === 'photo_check' || c.report?.photo) ? (
              <details>
                <summary>{c.video ? 'Watch the video' : 'See the photo'}</summary>
                <div className="photos">
                  {c.video ? (
                    <video
                      src={`/admin/photo/${c.report?.photo ?? c.item}`}
                      controls
                      preload="none"
                    />
                  ) : (
                    <img
                      src={`/admin/photo/${c.report?.photo ?? c.item}`}
                      alt="From the job"
                      loading="lazy"
                    />
                  )}
                </div>
                <Change
                  name="photo"
                  hidden={{ id: c.report?.photo ?? c.item }}
                  buttons={[
                    { label: 'Show it', name: 'show', value: 'yes' },
                    { label: 'Erase it', name: 'show', value: 'no', kind: 'danger' },
                  ]}
                >
                  <Why />
                </Change>
              </details>
            ) : null}
            {trust && !closed && c.report?.about === 'message' && c.report.item ? (
              <details>
                <summary>Take the message down</summary>
                <Change
                  row
                  name="take_down_words"
                  hidden={{ id: c.report.item, what: 'message' }}
                  buttons={[{ label: 'Take it down', kind: 'danger' }]}
                >
                  <Why />
                </Change>
              </details>
            ) : null}
            {trust && !closed && c.kind === 'review_words' ? (
              <>
                <p>
                  The stars already count. Show the words unless they threaten someone: a true
                  account of a threat stays.
                </p>
                <Change
                  row
                  name="held_review"
                  hidden={{ id: c.job ?? '', author: c.item ?? '' }}
                  buttons={[{ label: 'Show the words', name: 'show', value: 'yes', kind: 'main' }]}
                >
                  <Why />
                </Change>
                <details>
                  <summary>They break a rule</summary>
                  <Change
                    name="held_review"
                    hidden={{ id: c.job ?? '', author: c.item ?? '' }}
                    buttons={[
                      { label: 'Leave them out', name: 'show', value: 'no', kind: 'danger' },
                    ]}
                  >
                    <Pick label="Rule it breaks" name="rule" options={reviewRules} />
                    <Why />
                  </Change>
                </details>
              </>
            ) : null}
            {closed ? (
              <p className="muted">
                Closed by {c.closed_by ?? 'the system'}
                {c.closed_at ? `, ${moment(c.closed_at)}` : ''}. {c.note}
              </p>
            ) : c.kind === 'review_words' || (c.kind === 'photo_check' && c.item) ? null : (
              <Change row name="close_concern" hidden={{ id: c.id }} buttons={[{ label: 'Close' }]}>
                <Why label="What did you do about it?" />
              </Change>
            )}
          </>
        )}
      </Items>
    </section>
  );
}

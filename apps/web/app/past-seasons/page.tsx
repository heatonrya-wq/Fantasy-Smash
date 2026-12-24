import { SeasonCard, StoryList, TopStory } from '../../components/past-seasons';
import { PageHead, Section } from '../../components/ui';
import { PAST_SEASONS, STORIES, topStories } from '../../lib/past-seasons';

export const metadata = { title: 'Past seasons' };

export default function PastSeasons() {
  const stories = topStories();
  return <div className="page past"><PageHead title="Past seasons" />
    <TopStory stories={stories} start={Math.floor(Math.random() * stories.length)} />
    <div className="season-cards">{PAST_SEASONS.map(s => <SeasonCard key={s.id} season={s} />)}</div>
    <Section title="Stories" /><StoryList stories={STORIES} />
  </div>;
}

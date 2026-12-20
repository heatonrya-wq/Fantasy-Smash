import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GUIDE, guideRules } from '../../../components/guide';
import { GuideNav } from '../../../components/guide-nav';
import { currentSeason } from '../../../lib/api';
import '../about.css';

type Props = { params: Promise<{ section?: string[] }> };
const find = (path: string[] = []) => path.length > 1 ? -1 : path[0] ? GUIDE.findIndex(s => s.id === path[0]) : 0;
const href = (i: number) => i ? `/about/${GUIDE[i]!.id}` : '/about';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i = find((await params).section);
  return { title: i > 0 ? `${GUIDE[i]!.label} · How to Play` : 'How to Play', description: 'How Fantasy Smash works: the draft, lineups, scoring, votes, chemistry and playoffs.' };
}

export default async function About({ params }: Props) {
  const i = find((await params).section), section = GUIDE[i];
  if (!section) notFound();
  const rules = guideRules(await currentSeason().catch(() => null)); // the guide still works when the API is down
  const Heading = i ? 'h1' : 'h2';
  return <div className="page guide">
    {i === 0 && <section className="guide-hero">
      <span className="guide-label">HOW TO PLAY</span>
      <h1>What is Fantasy Smash?</h1>
      <p>A fantasy league for Super Smash Bros. Melee. The computer plays the matches. You draft the fighters and vote on their teams.</p>
      <div className="guide-facts"><span><b>26</b>fighters</span><span><b>13</b>doubles teams</span><span><b>12</b>weeks</span><span><b>5</b>nights a week</span></div>
    </section>}
    <div className="guide-layout">
      <GuideNav sections={GUIDE.map(({ id, label }) => ({ id, label }))} current={section.id} />
      <article className="guide-content">
        <span className="guide-label">{section.tag}</span>
        <Heading className="guide-title">{section.title}</Heading>
        <p className="guide-intro">{section.intro}</p>
        {section.body(rules)}
        <div className="guide-next">
          {i > 0 ? <Link href={href(i - 1)}>← {GUIDE[i - 1]!.label}</Link> : <span />}
          {i < GUIDE.length - 1 ? <Link href={href(i + 1)}>Next: {GUIDE[i + 1]!.label} →</Link> : <Link href="/leagues">Find a league →</Link>}
        </div>
      </article>
    </div>
  </div>;
}

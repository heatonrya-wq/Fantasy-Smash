import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { guideRules, type GuideSection } from '../../../components/guide';
import { guideFor } from '../../../components/guide-manager';
import { GuideNav } from '../../../components/guide-nav';
import { currentSeason } from '../../../lib/api';
import '../about.css';

type Props = { params: Promise<{ section?: string[] }> };
const find = (guide: GuideSection[], path: string[] = []) => path.length > 1 ? -1 : path[0] ? guide.findIndex(s => s.id === path[0]) : 0;
const load = async () => { const rules = guideRules(await currentSeason().catch(() => null)); return { rules, guide: guideFor(rules) }; }; // the guide still works when the API is down

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { guide } = await load(), i = find(guide, (await params).section);
  return { title: i > 0 ? `${guide[i]!.label} · How to Play` : 'How to Play', description: 'How Fantasy Smash works: the draft, each week, scoring and playoffs.' };
}

export default async function About({ params }: Props) {
  const { rules, guide } = await load(), i = find(guide, (await params).section), section = guide[i], href = (n: number) => (n ? `/about/${guide[n]!.id}` : '/about');
  if (!section && rules.season?.config.manager && (await params).section?.join() === 'voting') redirect('/about/your-week');
  if (!section) notFound();
  return <div className="page guide">
    <div className="guide-layout">
      <GuideNav sections={guide.map(({ id, label }) => ({ id, label }))} current={section.id} />
      <article className="guide-content">

        <h1 className="guide-title">{section.title}</h1>
        {section.body(rules)}
        <div className="guide-next">
          {i > 0 ? <Link href={href(i - 1)}>← {guide[i - 1]!.label}</Link> : <span />}
          {i < guide.length - 1 ? <Link href={href(i + 1)}>{guide[i + 1]!.label} →</Link> : <Link href="/leagues">Find a league →</Link>}
        </div>
      </article>
    </div>
  </div>;
}

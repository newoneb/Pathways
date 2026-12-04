// Explore (D-060): every tool in one place, by the question it answers.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SearchBox } from "@/components/SearchBox";

export const metadata = {
  title: "Explore career paths: people like you, Plan B, offers, schools and clubs",
  description: "Find people who started where you are, see where people went when plan A didn't work, compare offers, and see where your school's students go.",
};

const TOOLS: [string, string, string][] = [
  ["/careers", "Every career path", "Real estate, medicine, law, consulting, economics, tech, policy, media and more, by industry."],
  ["/live", "Who's hiring interns now", "Internships open now, found every hour from employers' job boards, with alerts when a firm opens."],
  ["/twins", "People like you", "Same kind of school, major, grades and goal: where they were one, three and five years later."],
  ["/plan-b", "If plan A doesn't work", "Where people went instead of banking, consulting, Big Tech or law school, and how it turned out."],
  ["/compare", "Compare offers", "Two employers, roles or industries side by side: what happened next, pay, hours and regret."],
  ["/schools", "Your school", "Each campus's recruiting census: what students go for, how it goes, first employers."],
  ["/how-to-become", "How people became one", "The routes people actually took into a role, ranked by how many took them."],
  ["/satisfaction", "Would they do it again?", "Expectations against reality, by industry, role, employer and school."],
  ["/clubs/new", "Your club's page", "One invite link; it fills in as members add their paths. No names."],
  ["/wrapped", "Recruiting Wrapped", "Your recruiting season as a card to share, with only what you choose to show."],
];

export default function ExplorePage() {
  return (
    <div>
      <PageHead title="Explore">
        <p className="standfirst mt-4">Start from the question you have.</p>
      </PageHead>
      <div className="mt-8 max-w-2xl">
        <SearchBox />
      </div>
      <ul className="mt-12 grid gap-x-10 gap-y-2 sm:grid-cols-2">
        {TOOLS.map(([href, title, text]) => (
          <li key={href} className="border-t border-rule">
            <Link href={href} className="group block py-4 no-underline">
              <span className="block text-xl font-semibold group-hover:underline">{title}</span>
              <span className="mt-1 block text-ink-2">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

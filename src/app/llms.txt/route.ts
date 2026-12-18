import { guides } from "@/app/(marketing)/docs/guides";
import { guideSearch } from "@/lib/guide-search";
import { SITE_URL } from "@/lib/product-links";
import { useCases } from "@/lib/use-cases";

export const dynamic = "force-static";

/** A plain summary for AI assistants that look for one (llmstxt.org). */
export function GET() {
  const link = (name: string, path: string, note: string) => `- [${name}](${SITE_URL}${path}): ${note}`;
  const body = [
    "# Access by AMS",
    "",
    "> Access by AMS (also called AMS Access) is a secure desktop app and web console for running coding contests, technical hiring tests and programming exams. Candidates use the app on Windows, macOS or Linux. Organizers set up, watch and review the round in a browser.",
    "",
    "It is made by AMS (Algorithms & Mathematics Society, https://www.amshq.in), the company behind the Derive and Ascent competitions. It is not related to other products or login systems called AMS.",
    "",
    "## Facts",
    "",
    "- Formats: solo rounds, team rounds of up to five people, and performance rounds that measure speed.",
    "- Languages: C++17, C++20, C++23, C17, Python, PyPy and Java 21. Team and performance rounds use C++.",
    "- Scoring: ICPC penalties, IOI subtasks or weighted partial credit. Problems can be imported as full Linux packages from Polygon.",
    "- AI proctoring: models on the candidate's computer detect no face, more than one face or a phone. People review every alert. The AI does not identify people or decide who cheated.",
    "- Monitoring: still photos and timed events, reviewed by people. No continuous video, audio or screen recording, and no face matching.",
    "- Limits: no plagiarism detection, no phone or tablet version, and no claim to stop every attempt to cheat.",
    "- Price: quoted for each round. There is no public price list.",
    "",
    "## Use cases",
    "",
    ...useCases.map((item) => link(item.name, `/use-cases/${item.slug}`, item.metaDescription)),
    "",
    "## Product",
    "",
    link("How Access works", "/product", "A round from setup to results."),
    link("Pricing", "/pricing", "How quotes work and what to send."),
    link("Security and privacy", "/security", "Controls, permissions and information used in a round."),
    link("Download", "/download", "Installers for Windows, macOS and Linux."),
    link("Release notes", "/changelog", "What changed in each version."),
    link("About AMS", "/about", "The company behind Access."),
    link("Contact", "/contact", "Plan a round or get help."),
    "",
    "## Guides",
    "",
    ...guides.map((guide) => link(guide.title, `/docs/${guide.slug}`, guideSearch[guide.slug].description)),
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

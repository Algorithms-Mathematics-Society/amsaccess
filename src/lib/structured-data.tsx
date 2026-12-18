import { isValidElement, type ReactNode } from "react";
import { AMS_PARTNERS_EMAIL, AMS_TEAM_EMAIL } from "./ams-contact";
import { AMS_WEBSITE_URL, SITE_URL } from "./product-links";

// Facts for search engines, in schema.org terms. Only say here what the page
// itself says: no ratings, customers or prices that a visitor cannot see.
// The company's own site defines this id, so both sites describe one company.
const ORGANIZATION = "https://www.amshq.in/#organization";
const WEBSITE = `${SITE_URL}/#website`;
const APP = `${SITE_URL}/#app`;

export const organization = {
  "@type": "Organization",
  "@id": ORGANIZATION,
  name: "Algorithms & Mathematics Society",
  alternateName: "AMS",
  url: AMS_WEBSITE_URL,
  logo: "https://www.amshq.in/brand/logo.png",
  description: "AMS identifies and measures exceptional technical ability through competitions, assessments and real-world challenges.",
  sameAs: ["https://www.linkedin.com/company/amshq/", "https://www.youtube.com/@amsalphaofficial"],
  contactPoint: [
    { "@type": "ContactPoint", contactType: "customer support", email: AMS_TEAM_EMAIL },
    { "@type": "ContactPoint", contactType: "sales", email: AMS_PARTNERS_EMAIL },
  ],
};

export const website = {
  "@type": "WebSite",
  "@id": WEBSITE,
  name: "Access by AMS",
  alternateName: ["AMS Access", "amsaccess.com"],
  url: `${SITE_URL}/`,
  inLanguage: "en",
  publisher: { "@id": ORGANIZATION },
};

export function application(version?: string) {
  return {
    "@type": "SoftwareApplication",
    "@id": APP,
    name: "Access by AMS",
    alternateName: "AMS Access",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Windows, macOS 12 or later, Linux",
    url: `${SITE_URL}/product`,
    downloadUrl: `${SITE_URL}/download`,
    description: "A secure desktop app for coding contests, hiring tests and programming exams, with a code judge and AI proctoring built in.",
    image: `${SITE_URL}/share-card.png`,
    sameAs: "https://www.linkedin.com/company/access-ams/",
    ...(version && { softwareVersion: version.replace(/^v/, "") }),
    featureList: [
      "AI face and phone detection on the device",
      "Full-screen exam window",
      "Code editor and automatic judge",
      "Solo, team and performance rounds",
      "Live monitoring and submission review",
    ],
    publisher: { "@id": ORGANIZATION },
  };
}

/** The words a visitor reads in a piece of JSX. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : "";
}

export const questions = (items: { question: string; answer: ReactNode }[]) => ({
  "@type": "FAQPage",
  mainEntity: items.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: textOf(answer).replace(/\s+/g, " ").trim() },
  })),
});

/** From the home page down to this one. */
export const breadcrumbs = (trail: [name: string, path: string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: [["Access by AMS", "/"], ...trail].map(([name, path], index) => ({
    "@type": "ListItem",
    position: index + 1,
    name,
    item: `${SITE_URL}${path}`,
  })),
});

export const article = (headline: string, description: string, path: string) => ({
  "@type": "TechArticle",
  headline,
  description,
  url: `${SITE_URL}${path}`,
  inLanguage: "en",
  about: { "@id": APP },
  author: { "@id": ORGANIZATION },
  publisher: { "@id": ORGANIZATION },
});

export function StructuredData({ graph }: { graph: object[] }) {
  // "<" is escaped so that no text can close the script element.
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": [organization, ...graph] }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

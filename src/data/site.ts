export const site = {
  name: 'Cornerstone Tech Advisory LLP',
  short: 'Cornerstone',
  url: 'https://cornerstonetech.co.in',
  tagline: 'Technology that feels human',
  description:
    'Cornerstone Tech Advisory LLP is a technology partner that listens first, then designs, builds and cares for software that makes work and life easier for the people you serve.',
  email: 'letsconnect@cornerstonetech.co.in',
  // Optional business details. Anything left empty is simply not rendered.
  details: {
    llpin: '',
    address: '',
    phone: '',
    linkedin: '',
  } as { llpin: string; address: string; phone: string; linkedin: string },
} as const;

// Public (non-secret) keys. Secrets live only in Cloudflare Pages settings; see docs/LEADS.md.
export const integrations = {
  // Cloudflare Turnstile site key (public). Dev and test builds (PUBLIC_SHOW_DRAFTS=1) use Cloudflare's always-pass
  // test key because the real widget only accepts cornerstonetech.co.in, www and the pages.dev address.
  turnstileSiteKey:
    import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ||
    (import.meta.env.DEV || import.meta.env.PUBLIC_SHOW_DRAFTS === '1' ? '1x00000000000000000000AA' : '0x4AAAAAAGdk9zfdcTkUUeAq'),
  // Cloudflare Web Analytics token (Analytics & Logs > Web Analytics > Add site > manual JS snippet). Empty disables it.
  webAnalyticsToken: import.meta.env.PUBLIC_CF_ANALYTICS_TOKEN || '',
  // Address that sends confirmation and whitepaper emails (must match EMAIL_FROM in wrangler.toml).
  senderEmail: 'insights@mail.cornerstonetech.co.in',
  // Set PUBLIC_LEAD_CAPTURE=0 at build time to replace the sign-up forms with an email link (for example before Resend and R2 are set up).
  leadCapture: import.meta.env.PUBLIC_LEAD_CAPTURE !== '0',
};

// Bump `version` whenever the consent wording changes; it is stored with every consent record.
export const consentText = {
  version: '2026-12-01',
  whitepaper: 'Email me this whitepaper. Cornerstone may note which of its articles I read so its follow-up is relevant.',
  newsletter: 'Also send me new insights and whitepapers (about once a month). I can unsubscribe at any time.',
};

export const nav = [
  { href: '/services/', label: 'Services' },
  { href: '/industries/', label: 'Industries' },
  { href: '/insights/', label: 'Insights' },
  { href: '/about/', label: 'About' },
  { href: '/contact/', label: 'Contact' },
];

export const technologies = {
  rowA: ['SAP S/4HANA', 'Salesforce', 'ServiceNow', 'Microsoft Dynamics 365', 'Oracle Cloud', 'Workday', 'AWS', 'Microsoft Azure', 'Google Cloud', 'Snowflake', 'Databricks', 'Power BI'],
  rowB: ['Generative AI', 'OpenAI', 'Kubernetes', 'Terraform', 'React', 'Angular', '.NET', 'Java · Spring', 'Python', 'Node.js', 'MuleSoft', 'Tableau', 'UiPath', 'Flutter'],
};

export const audiences = ['your team', 'your customers', 'your patients', 'your students', 'your community', 'your neighbourhood shop'];

export const purpose = {
  mission: {
    label: 'Our mission',
    icon: 'target',
    statement: 'To make technology feel human.',
    text: 'We listen first, explain simply and build software that gives people back their time, their confidence and their peace of mind.',
  },
  vision: {
    label: 'Our vision',
    icon: 'eye',
    statement: 'Technology that understands everyone it serves.',
    text: 'A world where every team, shop, clinic and classroom has technology that truly understands them, and a partner who stays beside them.',
  },
  pillars: [
    { icon: 'ear', title: 'People before platforms', text: 'We start with the people who will use what we build, and choose technology only once we understand them.' },
    { icon: 'compass', title: 'Clarity over complexity', text: 'Plain words, honest trade-offs and choices you can explain to anyone on your team.' },
    { icon: 'heart', title: 'Relationships over transactions', text: 'We measure success by how you feel years from now, not by how quickly a project closes.' },
  ],
};

export const needs = [
  { id: 'decide', label: 'Make a big decision with confidence', reply: 'Let us think it through together, honestly and independently.', services: ['digital-transformation-advisory', 'enterprise-applications', 'cloud-devops'] },
  { id: 'customers', label: 'Make customers feel known', reply: 'One complete picture of every customer, and tools your team enjoys.', services: ['crm-customer-platforms', 'data-analytics-bi', 'integration-apis'] },
  { id: 'time', label: 'Give my team back their time', reply: 'Gentle automation and simpler systems that take away the busywork.', services: ['ai-genai-automation', 'it-service-management', 'enterprise-applications'] },
  { id: 'data', label: 'Make sense of our data', reply: 'Trustworthy information, presented simply, for the people who need it.', services: ['data-analytics-bi', 'ai-genai-automation', 'integration-apis'] },
  { id: 'build', label: 'Build an app people love', reply: 'Thoughtful design, careful engineering and testing that catches problems early.', services: ['custom-software-products', 'quality-engineering', 'cloud-devops'] },
  { id: 'safe', label: 'Keep people and data safe', reply: 'Security built in from day one, and help with the standards you need to meet.', services: ['cybersecurity-compliance', 'cloud-devops', 'managed-services-talent'] },
  { id: 'care', label: 'Look after what we already have', reply: 'Round-the-clock care and familiar people who keep everything healthy.', services: ['managed-services-talent', 'it-service-management', 'quality-engineering'] },
];

export const firstMonth = [
  { when: 'Week 1', title: 'A relaxed first conversation', text: 'We listen to your story, your people and what success would feel like for you.' },
  { when: 'Week 2', title: 'A clear, honest picture', text: 'We look at what you have today and share options in plain language, with the trade-offs laid out.' },
  { when: 'Week 3', title: 'A plan you believe in', text: 'Priorities, timeline and people agreed together, so there are no surprises later.' },
  { when: 'Week 4', title: 'First steps you can see', text: 'Something real you can try, and a steady rhythm of weekly updates from familiar faces.' },
];

export const afterYouWrite = [
  { when: 'Within a working day', title: 'A real person replies', text: 'Your message is read by someone who will actually work with you, never an automated queue.' },
  { when: 'When it suits you', title: 'A relaxed first chat', text: 'A short call or meeting at a time that works for you. No slides, no pressure, just a conversation.' },
  { when: 'After we talk', title: 'Honest next steps', text: 'A clear suggestion of what could help, or a friendly pointer elsewhere if we are not the right fit.' },
];

export const chapters = [
  {
    n: '01',
    icon: 'ear',
    title: 'We listen',
    lead: 'Before a single line of code, we sit with you.',
    text: 'We want to understand the people behind the problem: the late nights, the workarounds, the hopes for what could be. Your story shapes everything that follows.',
  },
  {
    n: '02',
    icon: 'compass',
    title: 'We understand',
    lead: 'Then we map the path together, honestly.',
    text: 'Clear options in plain language, with the trade-offs laid out. No jargon, no pressure, and no recommending something just because it is popular.',
  },
  {
    n: '03',
    icon: 'code',
    title: 'We build, side by side',
    lead: 'You see progress every week, not just at the end.',
    text: 'Small, steady steps you can touch and try. We invite your team in, celebrate the wins with you and fix the bumps quickly and openly.',
  },
  {
    n: '04',
    icon: 'heart',
    title: 'We stay',
    lead: 'Going live is a beginning, not a goodbye.',
    text: 'We stay close after launch, keep things healthy and secure, and keep improving as your world changes. You will always know who to call.',
  },
];

export const ways = [
  { k: '01', title: 'A trusted second opinion', text: 'Short, focused guidance when you are facing a big decision and want an honest, independent view.' },
  { k: '02', title: 'A project, start to finish', text: 'We take an idea all the way to launch with a clear plan, steady updates and no surprises.' },
  { k: '03', title: 'An extension of your team', text: 'Skilled people who join your rhythm, share your goals and grow with you over time.' },
  { k: '04', title: 'Ongoing care', text: 'We look after the systems you rely on every day, so you can focus on the people you serve.' },
];

export const promises = [
  { icon: 'users', title: 'Real people, all the way through', text: 'The experienced people you meet on day one are the people who stay with you.' },
  { icon: 'compass', title: 'Honest advice', text: 'We recommend what is right for you, even when the right answer is simpler than you expected.' },
  { icon: 'shield', title: 'Safe hands', text: 'Your data and your trust are treated with the same care we would want for our own.' },
  { icon: 'heart', title: 'Care that continues', text: 'We are here long after launch, because good relationships do not end at go-live.' },
];

export const faqs = [
  { q: 'What kind of technology do you work with?', a: 'Most of what modern organisations rely on: SAP, Oracle, Microsoft Dynamics 365, Workday, Salesforce, ServiceNow, the major clouds (AWS, Azure, Google Cloud), data and AI platforms, and custom software built with React, .NET, Java, Python and Flutter. If it matters to your work, we are happy to talk about it.' },
  { q: 'We are a small organisation. Is that okay?', a: 'Absolutely. We work with start-ups, growing teams, family-run companies, charities and large organisations alike. Every relationship gets the same attention and the same care.' },
  { q: 'We are not technical. Will that be a problem?', a: 'Not at all. Explaining things clearly is part of our job. We use plain language, show rather than tell, and make sure you feel confident about every decision.' },
  { q: 'How do we begin?', a: 'Just write to letsconnect@cornerstonetech.co.in and tell us a little about what is on your mind. We usually reply within one working day and suggest a relaxed first conversation.' },
  { q: 'What happens once everything is live?', a: 'We stay with you. We keep an eye on things, help your people settle in, and keep improving as your needs grow. You will always have a familiar person to talk to.' },
  { q: 'How do you look after our information?', a: 'With great care. We are happy to sign an NDA, give access only to the people who need it, and build security in from the very first day. We can also help you prepare for ISO 27001, SOC 2, GDPR and India DPDP requirements.' },
];

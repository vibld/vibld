/**
 * The comparison pages (D214): vibld against other AI builders, facts only,
 * each with a public source (Chris, 2026-10-11).
 *
 * Every cell for another builder carries the URL it was read from and the
 * date it was checked; `test/comparisons.test.ts` fails on a cell without
 * one. A fact the vendor does not state publicly is "Not stated", never a
 * guess. vibld's own cells come from its source: the plans from
 * `plan-sources.ts`, the rest from the docs pages each one links to.
 *
 * There is no "who should choose" verdict and no score: the table is the
 * page. Each competitor cell keeps the vendor's own words it rests on in
 * `quote`, so a later check can find the sentence on the page again.
 */

export type RowKey =
  | 'freePlan'
  | 'cheapestPaid'
  | 'stack'
  | 'backend'
  | 'hosting'
  | 'zip'
  | 'github'
  | 'portable'
  | 'agents'
  | 'selfHost'
  | 'ownKey';

export const ROWS: { key: RowKey; label: string }[] = [
  { key: 'freePlan', label: 'Free plan' },
  { key: 'cheapestPaid', label: 'Cheapest paid plan' },
  { key: 'stack', label: 'What it builds with' },
  { key: 'backend', label: 'Backend and database' },
  { key: 'hosting', label: 'Hosting and custom domains' },
  { key: 'zip', label: 'Download the code' },
  { key: 'github', label: 'GitHub' },
  { key: 'portable', label: 'Runs without the builder' },
  { key: 'agents', label: 'MCP server or coding-agent plugin' },
  { key: 'selfHost', label: 'Run the builder yourself' },
  { key: 'ownKey', label: 'Your own model key' },
];

export interface Cell {
  text: string;
  /** Where the fact is stated: a vendor page, or a page on this site. */
  source: string;
  /** For another builder: the words on `source` the cell rests on. */
  quote?: string;
}

export interface Competitor {
  slug: string;
  name: string;
  /** The vendor's home page. */
  url: string;
  /** When every cell below was last read from its source, YYYY-MM-DD. */
  checked: string;
  /** One factual line about what the product is, from its own site. */
  summary: string;
  cells: Record<RowKey, Cell>;
}

export const COMPETITORS: Competitor[] = [
  {
    slug: 'lovable',
    name: 'Lovable',
    url: 'https://lovable.dev',
    checked: '2026-10-12',
    summary:
      'Lovable builds web apps from a chat, with a built-in backend it calls Lovable Cloud.',
    cells: {
      freePlan: {
        text: 'Yes. 5 build credits a day, up to 30 a month, plus 20 Cloud credits a month.',
        source: 'https://lovable.dev/pricing',
        quote:
          'The free plan includes a daily grant of 5 build credits (up to 30 a month), plus monthly grants of 20 Cloud credits.',
      },
      cheapestPaid: {
        text: 'Pro, $25 a month with 100 credits, or $250 a year.',
        source: 'https://docs.lovable.dev/introduction/subscription-plans',
        quote: '100 | $25 | $250 ($21/month)',
      },
      stack: {
        text: 'TanStack Start (React) for apps created from May 13, 2026; React and Vite before that. One stack for every project.',
        source: 'https://docs.lovable.dev/introduction/faq',
        quote:
          'Every project uses the same stack: TanStack Start for apps created from May 13, 2026 (June 22, 2026 for Enterprise workspaces), React + Vite for older apps',
      },
      backend: {
        text: 'Built in: Lovable Cloud, on Supabase, with a database, auth, storage and edge functions. Or connect your own Supabase project.',
        source: 'https://docs.lovable.dev/features/cloud',
        quote:
          "The built-in backend utilizes Supabase's open-source foundation",
      },
      hosting: {
        text: 'Publish to <subdomain>.lovable.app. Custom domains on paid plans.',
        source: 'https://docs.lovable.dev/features/publish',
        quote:
          'By default, your app is published to [url-subdomain].lovable.app',
      },
      zip: {
        text: 'The whole codebase as a .zip on paid plans.',
        source: 'https://docs.lovable.dev/features/code-mode',
        quote:
          'On paid plans, everyone with edit access to the project can click Download codebase at the bottom of the file panel to save the entire project as a .zip file.',
      },
      github: {
        text: 'Two-way sync with GitHub.',
        source: 'https://docs.lovable.dev/integrations/github',
        quote:
          'Export and two-way sync your Lovable project code with github.com, GitHub Enterprise Cloud, or GitHub Enterprise Server',
      },
      portable: {
        text: 'Yes, once it no longer calls Lovable services such as Lovable Cloud.',
        source:
          'https://docs.lovable.dev/tips-tricks/deployment-hosting-ownership',
        quote:
          'Yes, when it runs on your own hosting and no longer calls Lovable services.',
      },
      agents: {
        text: 'Yes. An MCP server at mcp.lovable.dev.',
        source: 'https://docs.lovable.dev/integrations/lovable-mcp-server',
        quote:
          'Lovable exposes itself as a Model Context Protocol (MCP) server at https://mcp.lovable.dev.',
      },
      selfHost: {
        text: 'Not stated.',
        source: 'https://docs.lovable.dev/llms-full.txt',
      },
      ownKey: {
        text: 'Not stated. Lovable chooses the model it builds with.',
        source: 'https://docs.lovable.dev/introduction/faq',
        quote:
          'Lovable chooses the model behind Build mode, Plan mode, and Chat mode in the project chat, and behind Chats, so you cannot pick a specific model for building.',
      },
    },
  },
  {
    slug: 'bolt',
    name: 'Bolt',
    url: 'https://bolt.new',
    checked: '2026-10-12',
    summary:
      'Bolt, from StackBlitz, builds JavaScript web apps in the browser, with a built-in database and hosting.',
    cells: {
      freePlan: {
        text: 'Yes. 300,000 tokens a day, up to 1 million a month.',
        source: 'https://bolt.new/pricing',
        quote:
          'Free plans have a 300,000 token daily limit and 1 million token monthly limit.',
      },
      cheapestPaid: {
        text: 'Pro, $25 a month billed monthly.',
        source: 'https://bolt.new/pricing',
        quote: 'Pro $25 per month billed monthly',
      },
      stack: {
        text: 'JavaScript-based web technologies; no one framework is fixed.',
        source: 'https://support.bolt.new/concepts/supported-technologies',
        quote: 'Bolt focuses on JavaScript-based web technologies.',
      },
      backend: {
        text: 'Built in: Bolt Database, with sign-up for your app’s users.',
        source: 'https://support.bolt.new/cloud/database',
        quote:
          'Built-in authentication management: Easily add user sign-up capabilities to your project.',
      },
      hosting: {
        text: 'Publish to a .bolt.host address on every plan. Custom domains on Pro.',
        source: 'https://support.bolt.new/cloud/hosting',
        quote:
          'All Bolt users, both Free and Pro, can publish their projects to a `.bolt.host` domain, although custom domains are only available for Pro users.',
      },
      zip: {
        text: 'Yes.',
        source: 'https://support.bolt.new/building/using-bolt/projects-files',
        quote:
          'You can download your project as a zip file to work on it outside of Bolt, using your own code editor.',
      },
      github: {
        text: 'Two-way: Bolt commits its changes and pulls changes made outside it every 30 seconds.',
        source: 'https://support.bolt.new/integrations/git',
        quote:
          'It also checks GitHub every 30 seconds for any updates made outside Bolt and pulls those in.',
      },
      portable: {
        text: 'From GitHub, publish with Bolt, Netlify or another service.',
        source: 'https://support.bolt.new/integrations/git',
        quote:
          'since your code lives in GitHub, you can publish your site using Bolt hosting, the Netlify integration, or another service you choose.',
      },
      agents: {
        text: 'Not stated. Bolt connects to outside MCP servers for context.',
        source: 'https://support.bolt.new/building/using-bolt/connect-mcp',
        quote:
          'Connect to an MCP server to give Bolt context from your external tools and data.',
      },
      selfHost: {
        text: 'bolt.diy, a separate open-source project, says it is under the MIT License and that the WebContainers API it uses has its own commercial terms.',
        source:
          'https://raw.githubusercontent.com/stackblitz-labs/bolt.diy/main/README.md',
        quote:
          'bolt.diy is open-source under the MIT License. It utilizes the WebContainers API, which has specific commercial licensing terms for enterprise deployment.',
      },
      ownKey: {
        text: 'Not stated. Bolt chooses the model behind each agent.',
        source: 'https://support.bolt.new/building/using-bolt/agents',
        quote:
          'You choose the agent that matches your work, and Bolt handles model selection behind the scenes.',
      },
    },
  },
  {
    slug: 'v0',
    name: 'v0',
    url: 'https://v0.app',
    checked: '2026-10-12',
    summary:
      'v0, from Vercel, builds Next.js apps from a chat and deploys them to Vercel.',
    cells: {
      freePlan: {
        text: 'Yes. 7 messages a day.',
        source: 'https://v0.app/pricing',
        quote: '7 message/day limit',
      },
      cheapestPaid: {
        text: 'Plus, $30 a user a month, with $30 of credits included.',
        source: 'https://v0.app/pricing',
        quote: '$30 of included monthly credits per user',
      },
      stack: {
        text: 'Next.js, React, TypeScript, Tailwind CSS and shadcn/ui.',
        source: 'https://v0.app/docs/faqs',
        quote:
          'v0 uses Next.js, React, TypeScript, Tailwind CSS, and shadcn/ui.',
      },
      backend: {
        text: 'Integrations: Upstash, Neon, Supabase and Vercel Blob.',
        source: 'https://v0.app/docs/databases',
        quote:
          'v0 enables simple, one-click database integrations with popular providers, including Upstash, Neon, Supabase, and Vercel Blob.',
      },
      hosting: {
        text: 'Deploys to a vercel.app address. Custom domains supported.',
        source: 'https://v0.app/docs/custom-domains',
        quote:
          'v0 provides all deployments with a unique `vercel.app` URL, but you can add custom domains',
      },
      zip: {
        text: 'Through its API (chats.downloadFiles).',
        source: 'https://v0.app/docs/api/v2/guides/mcp-server',
        quote: 'ZIP file downloads (`chats.downloadFiles`) are not exposed.',
      },
      github: {
        text: 'Two-way sync.',
        source: 'https://v0.app/docs/faqs',
        quote:
          'The bi-directional GitHub integration allows seamless syncing between local development and v0.',
      },
      portable: {
        text: 'Yes: export the code and deploy it elsewhere.',
        source: 'https://v0.app/docs/faqs',
        quote: 'You can still export code and deploy elsewhere.',
      },
      agents: {
        text: 'Yes. An MCP server, so another agent can use v0.',
        source: 'https://v0.app/docs/api/v2/guides/mcp-server',
        quote: 'The v0 MCP server lets another agent use v0.',
      },
      selfHost: {
        text: 'Not stated.',
        source: 'https://v0.app/docs/faqs',
      },
      ownKey: {
        text: 'Not stated. ChatGPT Plus and Pro subscribers can build with their ChatGPT plan.',
        source: 'https://v0.app/docs/chatgpt',
        quote:
          'ChatGPT Plus and Pro subscribers can use their ChatGPT subscription to build in v0.',
      },
    },
  },
  {
    slug: 'floot',
    name: 'Floot',
    url: 'https://floot.com',
    checked: '2026-10-12',
    summary:
      'Floot builds full-stack apps on its own hosting, mostly from your AI assistant through its MCP server.',
    cells: {
      freePlan: {
        text: 'Yes. 100 build actions a day.',
        source: 'https://floot.com/docs/getting-started/how-floot-works',
        quote: 'Free accounts get 100 build actions a day, with no weekly cap',
      },
      cheapestPaid: {
        text: 'Pro, $25 a month, or $250 a year.',
        source: 'https://floot.com/docs/faqs/billing-credits-and-plans',
        quote:
          'Both paid plans can also be billed yearly: Pro is $250 a year and Power $1,000 a year',
      },
      stack: {
        text: 'React and TypeScript, with serverless TypeScript endpoints.',
        source: 'https://floot.com/docs/best-practices/prompting-tips',
        quote:
          'Every Floot project is React and TypeScript on the front end, with serverless endpoints',
      },
      backend: {
        text: 'Built in: a managed database and storage, on AWS and Neon.',
        source: 'https://floot.com/docs/platform/security-and-data',
        quote:
          'Your database, your project source, and your files are stored on managed AWS and Neon infrastructure',
      },
      hosting: {
        text: 'Publish to <yourname>.floot.app. Custom domains on paid plans.',
        source: 'https://floot.com/docs/getting-started/how-floot-works',
        quote:
          'Publish to a free <yourname>.floot.app subdomain, either publicly or privately for people you invite. A custom domain is a paid-plan feature',
      },
      zip: {
        text: 'Yes, on paid plans.',
        source: 'https://floot.com/docs/faqs/code-data-and-exports',
        quote:
          'choose Get Code, then Download as ZIP. The download includes instructions for running it, and comes with every paid plan',
      },
      github: {
        text: 'Not stated.',
        source: 'https://floot.com/docs/faqs/code-data-and-exports',
      },
      portable: {
        text: 'After changes: the export does not build until its @floot/* imports are replaced.',
        source: 'https://floot.com/docs/projects/self-hosting',
        quote:
          'Any @floot/* import left in your code will fail to resolve, so the exported project does not build until you replace them',
      },
      agents: {
        text: 'Yes. An MCP server at mcp.floot.com/mcp.',
        source: 'https://floot.com/llms.txt',
        quote:
          'MCP endpoint: https://mcp.floot.com/mcp (streamable HTTP, OAuth)',
      },
      selfHost: {
        text: 'Not stated.',
        source: 'https://floot.com/docs/projects/self-hosting',
      },
      ownKey: {
        text: 'For AI features in a generated app, yes.',
        source: 'https://floot.com/docs/integrations/whats-built-in',
        quote:
          'or bring your own provider key instead and pay that provider directly',
      },
    },
  },
  {
    slug: 'turbofy',
    name: 'Turbofy',
    url: 'https://turbofy.com',
    checked: '2026-10-12',
    summary:
      'Turbofy is a hosted platform for business apps (tables, flows and pages), built mostly from coding agents through its plugin. Its prices are in euros.',
    cells: {
      freePlan: {
        text: 'Yes. A one-time budget of 2,500 credits.',
        source: 'https://turbofy.com/en/pricing',
        quote: 'One-time budget of 2,500 free credits',
      },
      cheapestPaid: {
        text: 'Professional, €19 a month billed annually.',
        source: 'https://turbofy.com/en/pricing',
        quote: '€19/ month',
      },
      stack: {
        text: 'Code blocks (.tsx, .ts, .jsx, .js, .css, .json) on Turbofy’s own runtime.',
        source: 'https://turbofy.com/en/data-portability',
        quote:
          'source files are made available as plain text in their original file format, namely .tsx, .ts, .jsx, .js, .css and .json.',
      },
      backend: {
        text: 'Built in: tables, flows, functions and an API, on AWS.',
        source: 'https://turbofy.com/en/faq',
        quote: 'Its managed infrastructure runs on AWS',
      },
      hosting: {
        text: 'Included: publish makes an app live at its public address.',
        source: 'https://docs.turbofy.com/en/apps',
        quote:
          'Publish makes the current state of the app live at its public address.',
      },
      zip: {
        text: 'Not stated. Block code, data and files export through the API.',
        source: 'https://turbofy.com/en/data-portability',
      },
      github: {
        text: 'Not stated.',
        source: 'https://docs.turbofy.com/en/mcp',
      },
      portable: {
        text: 'The runtime that runs apps is not part of the export.',
        source: 'https://turbofy.com/en/data-portability',
        quote:
          "the source code of the Turbofy® platform itself and of the runtime that executes customer apps, other than the customer's own block code under Section 1;",
      },
      agents: {
        text: 'Yes. A plugin for Claude, Codex, Cursor and OpenCode.',
        source: 'https://docs.turbofy.com/en/mcp',
        quote:
          'Turbofy ships as a plugin for Claude, Codex, Cursor and OpenCode.',
      },
      selfHost: {
        text: 'On the Enterprise plan: self-host in your existing AWS account.',
        source: 'https://turbofy.com/en/pricing',
        quote: 'Self-host in existing AWS account',
      },
      ownKey: {
        text: 'Yes, for the built-in chat: any OpenAI-compatible provider.',
        source: 'https://docs.turbofy.com/en/custom-models',
        quote:
          'Add your provider’s API address, API key and model ID to your workspace.',
      },
    },
  },
];

export function competitorFor(slug: string): Competitor | undefined {
  return COMPETITORS.find((competitor) => competitor.slug === slug);
}

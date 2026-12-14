import { type Cell, type RowKey } from './competitors.ts';
import { FREE_PLAN, PLANS } from './plan-sources.ts';
import { dollars, priceLabel } from './plans.ts';

/**
 * vibld's own column on the comparison pages (D214), from its source: the
 * plans from `plan-sources.ts`, the rest from the pages each cell links to.
 * Apart from `competitors.ts` because the plans are read with Vite's `?raw`
 * imports, which the site's module list and its tests cannot load.
 */
const build = PLANS.plans.find((plan) => plan.id === 'build')!;
const free = PLANS.plans.find((plan) => plan.id === 'free')!;

export const VIBLD: Record<RowKey, Cell> = {
  freePlan: {
    text: `Yes. Builds with ${FREE_PLAN.models}, keeps up to ${FREE_PLAN.activeProjects} active projects, and includes ${dollars(free.monthlyCents)} of model spend a month once a card is saved (not charged).`,
    source: '/pricing',
  },
  cheapestPaid: {
    text: `${build.name}, ${priceLabel(build.price!.monthly)} a month or ${priceLabel(build.price!.annual)} a year, with ${dollars(build.monthlyCents)} of model spend included each month.`,
    source: '/pricing',
  },
  stack: {
    text: 'React, TypeScript and Vite, styled with Tailwind and shadcn/ui.',
    source: '/features',
  },
  backend: {
    text: 'None built in: a generated project is frontend code. Sign-in and forms for your app’s users are on the roadmap.',
    source: '/roadmap',
  },
  hosting: {
    text: 'Publish to <slug>.vibld-preview.dev. Custom domains on Build and Ship.',
    source: '/docs/the-builder',
  },
  zip: {
    text: 'Yes, on every plan, Free included.',
    source: '/docs/taking-your-code',
  },
  github: {
    text: 'One way: a commit and a pull request on a repository you can push to. vibld does not read code back.',
    source: '/docs/taking-your-code',
  },
  portable: {
    text: 'Yes. Ordinary source with no vibld runtime, and a README that says how to run and build it.',
    source: '/docs/data-portability',
  },
  agents: {
    text: 'Yes. An MCP server at app.vibld.com/mcp, usable from Claude, Claude Code and Cursor.',
    source: '/docs/assistants',
  },
  selfHost: {
    text: 'Yes. The source is in a public repository with an Apache 2.0 LICENSE file, and runs on Cloudflare or under Docker.',
    source: '/docs/hosted-vs-self-hosted',
  },
  ownKey: {
    text: 'On a self-hosted copy or the command line. The hosted service sells model spend instead.',
    source: '/docs/hosted-vs-self-hosted',
  },
};

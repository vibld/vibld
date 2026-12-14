import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dependentsOf, importGraph } from '../src/dependents.ts';

/** "What would this change break", read from a project's imports (D217). */

const project = [
  {
    path: 'index.html',
    content:
      '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
  },
  {
    path: 'src/main.tsx',
    content: [
      "import { createRoot } from 'react-dom/client';",
      "import App from './App';",
      "import './index.css';",
      "createRoot(document.getElementById('root')!).render(<App />);",
    ].join('\n'),
  },
  {
    path: 'src/App.tsx',
    content: [
      "import { lazy } from 'react';",
      "import { Routes, Route } from 'react-router-dom';",
      "import Home from '@/pages/Home';",
      "const Pricing = lazy(() => import('./pages/Pricing'));",
      '// import Old from "./pages/Old";',
      'export default function App() {',
      '  return (',
      '    <Routes>',
      '      <Route path="/" element={<Home />} />',
      '      <Route path="/pricing" element={<Pricing />} />',
      '    </Routes>',
      '  );',
      '}',
    ].join('\n'),
  },
  {
    path: 'src/pages/Home.tsx',
    content: [
      "import { Button, type ButtonProps } from '@/components/ui/button';",
      "import { Hero } from '../components/Hero';",
      'export default function Home() { return <Hero />; }',
    ].join('\n'),
  },
  {
    path: 'src/pages/Pricing.tsx',
    content: [
      "import { Button } from '@/components/ui/button';",
      'export default function Pricing() { return <Button />; }',
    ].join('\n'),
  },
  {
    path: 'src/components/Hero.tsx',
    content: [
      "import { Button as Cta } from './ui/button';",
      "const icons = import.meta.glob('../icons/*.svg');",
      'export function Hero() { return <Cta />; }',
    ].join('\n'),
  },
  {
    path: 'src/components/ui/index.ts',
    content: "export * from './button';\nexport { cn } from '../../lib/utils';",
  },
  {
    path: 'src/components/ui/button.tsx',
    content:
      "import { cn } from '@/lib/utils';\nexport function Button() { return null; }",
  },
  { path: 'src/lib/utils.ts', content: 'export function cn() {}' },
  { path: 'src/index.css', content: "@import './theme.css';" },
  { path: 'src/theme.css', content: ':root {}' },
  {
    path: 'src/lib/loader.ts',
    content: 'export const load = (name: string) => import(`./pages/${name}`);',
  },
];

describe("a project's import graph", () => {
  it('follows relative, aliased, lazy, re-exported and stylesheet imports', () => {
    const { edges } = importGraph(project);
    const pairs = edges.map((edge) => `${edge.from} -> ${edge.to}`);
    for (const expected of [
      'src/main.tsx -> src/App.tsx',
      'src/main.tsx -> src/index.css',
      'src/App.tsx -> src/pages/Home.tsx',
      'src/App.tsx -> src/pages/Pricing.tsx',
      'src/components/Hero.tsx -> src/components/ui/button.tsx',
      'src/components/ui/index.ts -> src/components/ui/button.tsx',
      'src/components/ui/index.ts -> src/lib/utils.ts',
      'src/index.css -> src/theme.css',
    ]) {
      assert.ok(pairs.includes(expected), `missing ${expected}`);
    }
    // A commented-out import is not an import.
    assert.ok(!pairs.some((pair) => pair.includes('Old')));
  });

  it('records what each importer takes', () => {
    const { edges } = importGraph(project);
    const home = edges.find(
      (edge) =>
        edge.from === 'src/pages/Home.tsx' &&
        edge.to === 'src/components/ui/button.tsx',
    );
    assert.deepEqual(home?.names, ['Button', 'ButtonProps']);
    assert.equal(home?.line, 1);
    const hero = edges.find((edge) => edge.from === 'src/components/Hero.tsx');
    assert.deepEqual(hero?.names, ['Button']);
  });

  it('reads the routes and the page behind each', () => {
    assert.deepEqual(importGraph(project).routes, [
      { path: '/', file: 'src/pages/Home.tsx', definedIn: 'src/App.tsx' },
      {
        path: '/pricing',
        file: 'src/pages/Pricing.tsx',
        definedIn: 'src/App.tsx',
      },
    ]);
  });

  it('says where it cannot follow a reference', () => {
    const reasons = importGraph(project).unfollowed.map(
      (entry) => `${entry.path}:${entry.line} ${entry.reason}`,
    );
    assert.ok(
      reasons.includes(
        'src/components/Hero.tsx:2 a glob pattern: every file it matches may be loaded',
      ),
    );
    assert.ok(
      reasons.includes('src/lib/loader.ts:1 the module is chosen at run time'),
    );
  });
});

describe('reading only what the code does', () => {
  const sample = [
    {
      path: 'src/pages/Docs.tsx',
      content: [
        '/*',
        ' * The docs page.',
        ' */',
        "import { Card } from '../components/Card';",
        'const snippet = `',
        "import Button from './button';",
        '`;',
        'export default function Docs() {',
        "  return <pre>import Ghost from './ghost';</pre>;",
        '}',
      ].join('\n'),
    },
    { path: 'src/components/Card.tsx', content: 'export function Card() {}' },
    { path: 'src/pages/button.tsx', content: 'export default 1;' },
    {
      path: 'src/router.tsx',
      content: [
        "import Home from './pages/Home';",
        "import About from './pages/About';",
        'export const routes = [',
        '  { index: true, element: <Home /> },',
        "  { path: 'about', Component: About },",
        '];',
      ].join('\n'),
    },
    {
      path: 'src/pages/Home.tsx',
      content: 'export default function Home() {}',
    },
    {
      path: 'src/pages/About.tsx',
      content: 'export default function About() {}',
    },
    { path: 'src/app.css', content: '/* theme */\n@import url(./theme.css);' },
    { path: 'src/theme.css', content: ':root {}' },
  ];

  it('takes no import from a string, a template literal or JSX text', () => {
    const { edges, unfollowed } = importGraph(sample);
    const from = edges.filter((edge) => edge.from === 'src/pages/Docs.tsx');
    assert.deepEqual(
      from.map((edge) => edge.to),
      ['src/components/Card.tsx'],
    );
    assert.ok(!unfollowed.some((entry) => entry.path === 'src/pages/Docs.tsx'));
  });

  it("gives an import's line in the file as written", () => {
    const card = importGraph(sample).edges.find(
      (edge) => edge.from === 'src/pages/Docs.tsx',
    );
    assert.equal(card?.line, 4);
    const css = importGraph(sample).edges.find(
      (edge) => edge.from === 'src/app.css',
    );
    assert.equal(css?.line, 2);
  });

  it('follows an unquoted stylesheet url', () => {
    assert.ok(
      importGraph(sample).edges.some(
        (edge) => edge.from === 'src/app.css' && edge.to === 'src/theme.css',
      ),
    );
  });

  it('reads an index route written as an object', () => {
    assert.deepEqual(importGraph(sample).routes, [
      {
        path: '(index)',
        file: 'src/pages/Home.tsx',
        definedIn: 'src/router.tsx',
      },
      {
        path: 'about',
        file: 'src/pages/About.tsx',
        definedIn: 'src/router.tsx',
      },
    ]);
  });

  it('reads route objects in any order, and no route in a literal', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import About from './About';",
          "import Home from './Home';",
          'const sample = \'<Route path="/example" element={<Home />} />\';',
          'export const routes = [',
          "  { Component: About, path: '/about' },",
          "  { id: 'home', path: '/', element: <Home /> },",
          '];',
        ].join('\n'),
      },
      { path: 'src/About.tsx', content: 'export default 1;' },
      { path: 'src/Home.tsx', content: 'export default 1;' },
    ];
    assert.deepEqual(
      importGraph(files)
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      ['/ src/Home.tsx', '/about src/About.tsx'],
    );
  });

  it('ties a wrapped page to its route, and no route to index={false}', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import RequireAuth from './RequireAuth';",
          "import Dashboard from './Dashboard';",
          "import Layout from './Layout';",
          'export const app = (',
          '  <Routes>',
          '    <Route index={false} element={<Layout />} />',
          '    <Route path="/app" element={<RequireAuth><Dashboard /></RequireAuth>} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/RequireAuth.tsx', content: 'export default 1;' },
      { path: 'src/Dashboard.tsx', content: 'export default 1;' },
      { path: 'src/Layout.tsx', content: 'export default 1;' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/app src/RequireAuth.tsx', '/app src/Dashboard.tsx'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/Dashboard.tsx']).routes.map(
        (route) => route.path,
      ),
      ['/app'],
    );
  });

  it('ties both pages of a conditional element to its route', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import Dashboard from './Dashboard';",
          "import Login from './Login';",
          'export const app = (loggedIn: boolean) => (',
          '  <Route path="/" element={loggedIn ? <Dashboard /> : <Login />} />',
          ');',
        ].join('\n'),
      },
      { path: 'src/Dashboard.tsx', content: 'export default 1;' },
      { path: 'src/Login.tsx', content: 'export default 1;' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => route.file),
      ['src/Dashboard.tsx', 'src/Login.tsx'],
    );
  });

  it('follows require in a CommonJS file', () => {
    const files = [
      {
        path: 'src/config.cjs',
        content:
          "const helper = require('./helper');\nconst x = require(name);",
      },
      { path: 'src/helper.cjs', content: 'module.exports = 1;' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.edges.map((edge) => `${edge.to} ${edge.line}`),
      ['src/helper.cjs 1'],
    );
    assert.deepEqual(
      graph.unfollowed.map((entry) => `${entry.line} ${entry.reason}`),
      ['2 the module is chosen at run time'],
    );
  });

  it('follows Sass @use and @forward to partials', () => {
    const files = [
      {
        path: 'src/styles/main.scss',
        content: "@use './tokens';\n@forward 'mixins';\n@use 'sass:math';",
      },
      { path: 'src/styles/_tokens.scss', content: '$a: 1;' },
      { path: 'src/styles/mixins/_index.scss', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/styles/_tokens.scss', 'src/styles/mixins/_index.scss'],
    );
  });

  it('nests routes under their layouts, in JSX and in objects', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import SiteLayout from './SiteLayout';",
          "import Home from './Home';",
          "import Docs from './Docs';",
          "import Intro from './Intro';",
          'export const app = (',
          '  <Routes>',
          '    <Route element={<SiteLayout />}>',
          '      <Route index element={<Home />} />',
          '      <Route path="docs" element={<Docs />}>',
          '        <Route path="intro" element={<Intro />} />',
          '      </Route>',
          '    </Route>',
          '  </Routes>',
          ');',
          'export const routes = [',
          '  { element: <SiteLayout />, children: [',
          "    { path: '/about', element: <Home /> },",
          '  ] },',
          '];',
        ].join('\n'),
      },
      ...['SiteLayout', 'Home', 'Docs', 'Intro'].map((name) => ({
        path: `src/${name}.tsx`,
        content: 'export default 1;',
      })),
    ];
    const through = (file: string) =>
      dependentsOf(files, [file]).routes.map((route) => route.path);
    assert.deepEqual(
      [...new Set(through('src/SiteLayout.tsx'))],
      ['(index)', 'docs', 'docs/intro', '/about'],
    );
    assert.deepEqual(
      [...new Set(through('src/Docs.tsx'))],
      ['docs', 'docs/intro'],
    );
  });

  it("resolves an extensionless import in the sheet's own dialect", () => {
    const files = [
      { path: 'src/main.less', content: "@import './tokens';" },
      { path: 'src/tokens.scss', content: '' },
      { path: 'src/tokens.less', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/tokens.less'],
    );
  });

  it('reads route-config helpers and lazy route modules', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';",
          'export default [',
          "  index('routes/home.tsx'),",
          "  layout('routes/shell.tsx', [route('pricing', 'routes/pricing.tsx')]),",
          '] satisfies RouteConfig;',
        ].join('\n'),
      },
      {
        path: 'src/router.ts',
        content:
          "export const routes = [{ path: '/reports', lazy: () => import('./Reports') }, { path: '/audit', lazy: async () => { const mod = await import('./Audit'); return mod; } }];",
      },
      ...[
        'app/routes/home.tsx',
        'app/routes/shell.tsx',
        'app/routes/pricing.tsx',
        'src/Reports.tsx',
        'src/Audit.tsx',
      ].map((path) => ({ path, content: 'export default 1;' })),
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.routes.map((route) => `${route.path} ${route.file}`),
      [
        '(index) app/routes/home.tsx',
        'pricing app/routes/shell.tsx',
        'pricing app/routes/pricing.tsx',
        '/reports src/Reports.tsx',
        '/audit src/Audit.tsx',
      ],
    );
    assert.deepEqual(
      dependentsOf(files, ['app/routes/pricing.tsx']).direct.map(
        (entry) => entry.path,
      ),
      ['app/routes.ts'],
    );
  });

  it('reads a renamed Route and a computed path', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route as RouterRoute } from 'react-router-dom';",
          "import Home from './Home';",
          "const HOME_PATH = '/';",
          'export const app = <RouterRoute path={HOME_PATH} element={<Home />} />;',
        ].join('\n'),
      },
      { path: 'src/Home.tsx', content: 'export default 1;' },
    ];
    assert.deepEqual(importGraph(files).routes, [
      {
        path: '(computed path)',
        file: 'src/Home.tsx',
        definedIn: 'src/App.tsx',
      },
    ]);
  });

  it('reports an asset url built at run time as unfollowed', () => {
    const files = [
      {
        path: 'src/icon.ts',
        content:
          'export const icon = (name: string) =>\n  new URL(`./icons/${name}.svg`, import.meta.url);',
      },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map(
        (entry) => `${entry.line} ${entry.reason}`,
      ),
      ['2 the module is chosen at run time'],
    );
  });

  it('takes no import from a string in a stylesheet', () => {
    const files = [
      {
        path: 'src/demo.css',
        content: '.demo::after { content: "@import \'./theme.css\'"; }',
      },
      { path: 'src/theme.css', content: ':root {}' },
    ];
    assert.deepEqual(importGraph(files).edges, []);
  });

  it('reads a script the parser cannot from its text', () => {
    const broken = [
      {
        path: 'src/a.ts',
        content: "/* x\n */\nimport { b } from './b';\nconst = = ;",
      },
      { path: 'src/b.ts', content: 'export const b = 1;' },
    ];
    const edge = importGraph(broken).edges[0];
    assert.equal(edge?.to, 'src/b.ts');
    assert.equal(edge?.line, 3);
  });

  it('takes no import from a literal in a script it cannot parse', () => {
    const broken = [
      {
        path: 'src/a.ts',
        content:
          "const sample = `\nimport Foo from './Foo';\n`;\nconst s = \"import('./Foo')\";\nconst = = ;",
      },
      { path: 'src/Foo.ts', content: 'export default 1;' },
    ];
    const graph = importGraph(broken);
    assert.deepEqual(graph.edges, []);
    assert.deepEqual(graph.unfollowed, []);
  });

  it('follows the fonts and images a stylesheet loads', () => {
    const files = [
      {
        path: 'app/app.css',
        content: [
          "@import url('./base.css');",
          "@font-face { src: url('/fonts/Inter.woff2') format('woff2'); }",
          '.hero { background: url(images/hero.jpg?v=2); }',
          ".icon { mask: url('data:image/svg+xml;utf8,<svg/>'); }",
          '.remote { background: url(https://example.com/a.png); }',
          '.grad { fill: url(#grad); }',
          '.label::after { content: "url(./nope.png)"; }',
        ].join('\n'),
      },
      { path: 'app/base.css', content: '' },
      { path: 'public/fonts/Inter.woff2', content: '' },
      { path: 'app/fonts/Inter.woff2', content: '' },
      { path: 'app/images/hero.jpg', content: '' },
      { path: 'app/nope.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.line} ${edge.to}`),
      ['1 app/base.css', '2 public/fonts/Inter.woff2', '3 app/images/hero.jpg'],
    );
  });

  it('reads a lazy JSX route as its page', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          'export const app = (',
          '  <Routes>',
          '    <Route path="/reports" lazy={() => import(\'./Reports\')} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Reports.tsx', content: 'export function Component() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/reports src/Reports.tsx'],
    );
  });

  it('reads Route through a router namespace, not any .Route', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import * as RR from 'react-router-dom';",
          "import { Wizard } from './Wizard';",
          "import Home from './Home';",
          'export const app = (',
          '  <RR.Routes>',
          '    <RR.Route path="/" element={<Home />} />',
          '    <Wizard.Route path="/step" element={<Home />} />',
          '  </RR.Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Wizard.tsx', content: 'export const Wizard = {};' },
      { path: 'src/Home.tsx', content: 'export default function Home() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/ src/Home.tsx'],
    );
  });

  it('resolves a bare new URL beside the module', () => {
    const files = [
      {
        path: 'src/logo.ts',
        content:
          "export const logo = new URL('images/logo.png', import.meta.url);",
      },
      { path: 'src/images/logo.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/images/logo.png'],
    );
  });

  it('imports a root-relative script path from the root, then public', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content:
          "import logo from '/logo.svg?url';\nimport { a } from '/src/lib/a';",
      },
      { path: 'src/logo.svg', content: '' },
      { path: 'public/logo.svg', content: '' },
      { path: 'src/src/lib/a.ts', content: '' },
      { path: 'src/lib/a.ts', content: 'export const a = 1;' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['public/logo.svg', 'src/lib/a.ts'],
    );
  });

  it('reads a TypeScript import-equals require', () => {
    const files = [
      {
        path: 'src/a.cts',
        content: "import helper = require('./helper');\nexport = helper;",
      },
      { path: 'src/helper.cts', content: 'export = 1;' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.kind} ${edge.to}`),
      ['static src/helper.cts'],
    );
  });

  it('reads a TypeScript import type', () => {
    const files = [
      {
        path: 'src/a.ts',
        content: "export type User = import('./types').Models.User;",
      },
      { path: 'src/types.ts', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map(
        (edge) => `${edge.kind} ${edge.to} ${edge.names}`,
      ),
      ['static src/types.ts Models'],
    );
  });

  it('follows the entry module and files an HTML page loads', () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<!doctype html>',
          '<!-- <script src="/src/old.tsx"></script> -->',
          '<link rel="icon" href="/favicon.svg" />',
          '<link rel="canonical" href="/" />',
          '<link href="https://fonts.googleapis.com/css2" rel="stylesheet" />',
          "<p>Don't miss it</p>",
          '<script type="module" src="/src/main.tsx"></script>',
        ].join('\n'),
      },
      { path: 'src/main.tsx', content: '' },
      { path: 'src/old.tsx', content: '' },
      { path: 'public/favicon.svg', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.edges.map((edge) => `${edge.line} ${edge.to}`),
      ['3 public/favicon.svg', '7 src/main.tsx'],
    );
    assert.deepEqual(graph.unfollowed, []);
  });

  it('follows root-relative files JSX loads by a literal', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          'export const app = (',
          '  <>',
          '    <link rel="icon" href="/favicon.svg" />',
          '    <img src="/src/assets/logo.svg" srcSet="/a.png 1x, /b.png 2x" />',
          '    <video src="/media/hero.mp4" poster={"/media/poster.jpg"} />',
          '    <a href="/about">About</a>',
          '    <img src="relative.png" />',
          '  </>',
          ');',
        ].join('\n'),
      },
      { path: 'public/favicon.svg', content: '' },
      { path: 'src/assets/logo.svg', content: '' },
      { path: 'public/a.png', content: '' },
      { path: 'public/media/hero.mp4', content: '' },
      { path: 'public/media/poster.jpg', content: '' },
      { path: 'src/relative.png', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.edges.map((edge) => edge.to),
      [
        'public/favicon.svg',
        'src/assets/logo.svg',
        'public/a.png',
        'public/media/hero.mp4',
        'public/media/poster.jpg',
      ],
    );
    assert.deepEqual(graph.unfollowed, []);
  });

  it('reports a route helper whose module is computed', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { route } from '@react-router/dev/routes';",
          "const page = 'routes/home.tsx';",
          "export default [route('/home', page)];",
        ].join('\n'),
      },
      { path: 'app/routes/home.tsx', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.unfollowed.map((entry) => `${entry.line} ${entry.reason}`),
      ['3 the module is chosen at run time'],
    );
  });

  it('nests a route rendered inside an expression under its parent', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import Layout from './Layout';",
          "import Users from './Users';",
          "import Roles from './Roles';",
          "import Nope from './Nope';",
          'export const app = (',
          '  <Routes>',
          '    <Route path="/admin" element={<Layout />}>',
          '      {enabled && <Route path="users" element={<Users />} />}',
          '      {admin ? <Route path="roles" element={<Roles />} /> : <Route path="nope" element={<Nope />} />}',
          '    </Route>',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Layout.tsx', content: 'export default function L() {}' },
      { path: 'src/Users.tsx', content: 'export default function U() {}' },
      { path: 'src/Roles.tsx', content: 'export default function R() {}' },
      { path: 'src/Nope.tsx', content: 'export default function N() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        '/admin src/Layout.tsx',
        '/admin/users src/Layout.tsx',
        '/admin/users src/Users.tsx',
        '/admin/roles src/Layout.tsx',
        '/admin/roles src/Roles.tsx',
        '/admin/nope src/Layout.tsx',
        '/admin/nope src/Nope.tsx',
      ],
    );
  });

  it('reads every resource attribute in an HTML tag, srcset too', () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<video src="/movie.mp4" poster="/poster.jpg"></video>',
          '<picture><source srcset="/hero.webp 1x, /hero@2x.webp 2x" /></picture>',
        ].join('\n'),
      },
      { path: 'public/movie.mp4', content: '' },
      { path: 'public/poster.jpg', content: '' },
      { path: 'public/hero.webp', content: '' },
      { path: 'public/hero@2x.webp', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      [
        'public/movie.mp4',
        'public/poster.jpg',
        'public/hero.webp',
        'public/hero@2x.webp',
      ],
    );
  });

  it('reads route helpers through a namespace import', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import * as routes from '@react-router/dev/routes';",
          "export default [routes.route('users', './users.tsx')];",
        ].join('\n'),
      },
      { path: 'app/users.tsx', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.routes.map((route) => `${route.path} ${route.file}`),
      ['users app/users.tsx'],
    );
    assert.deepEqual(
      graph.edges.map((edge) => edge.to),
      ['app/users.tsx'],
    );
  });

  it('reads unquoted HTML attributes', () => {
    const files = [
      {
        path: 'index.html',
        content:
          '<script type=module src=/src/main.tsx></script>\n<img src=/logo.svg>',
      },
      { path: 'src/main.tsx', content: '' },
      { path: 'public/logo.svg', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/main.tsx', 'public/logo.svg'],
    );
  });

  it('keeps a pathless group of route objects under its parent', () => {
    const files = [
      {
        path: 'src/router.tsx',
        content: [
          "import Users from './Users';",
          'export const routes = [',
          "  { path: '/admin', children: [{ children: [{ path: 'users', Component: Users }] }] },",
          '];',
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: 'export default function U() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/admin/users src/Users.tsx'],
    );
  });

  it('takes no route from a bare Route bound to something else', () => {
    const files = [
      {
        path: 'src/Steps.tsx',
        content: [
          "import { Route } from './Wizard';",
          "import Home from './Home';",
          'export const steps = <Route path="/step" element={<Home />} />;',
        ].join('\n'),
      },
      { path: 'src/Wizard.tsx', content: 'export const Route = () => null;' },
      { path: 'src/Home.tsx', content: 'export default function Home() {}' },
    ];
    assert.deepEqual(importGraph(files).routes, []);
  });

  it('nests spread route helpers under their layout', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { layout, prefix, route } from '@react-router/dev/routes';",
          'export default [',
          "  layout('./Layout.tsx', [...prefix('admin', [route('users', './Users.tsx')])]),",
          '];',
        ].join('\n'),
      },
      { path: 'app/Layout.tsx', content: '' },
      { path: 'app/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['admin/users app/Layout.tsx', 'admin/users app/Users.tsx'],
    );
  });

  it('keeps every page a conditional lazy component may load', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "const Page = lazy(() => (flag ? import('./A') : import('./B')));",
          'export const app = <Route path="/page" element={<Page />} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: 'export default function A() {}' },
      { path: 'src/B.tsx', content: 'export default function B() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/page src/A.tsx', '/page src/B.tsx'],
    );
  });

  it('nests route objects kept in a declared array or a spread', () => {
    const files = [
      {
        path: 'src/router.tsx',
        content: [
          "import Layout from './Layout';",
          "import Users from './Users';",
          "import Roles from './Roles';",
          "const kids = [{ path: 'users', Component: Users }];",
          'export const routes = [',
          "  { path: '/admin', element: <Layout />, children: kids },",
          "  { path: '/team', element: <Layout />, children: [...kids, { path: 'roles', Component: Roles }] },",
          '];',
        ].join('\n'),
      },
      { path: 'src/Layout.tsx', content: 'export default function L() {}' },
      { path: 'src/Users.tsx', content: 'export default function U() {}' },
      { path: 'src/Roles.tsx', content: 'export default function R() {}' },
    ];
    const found = importGraph(files).routes.map(
      (route) => `${route.path} ${route.file}`,
    );
    assert.ok(found.includes('/admin/users src/Users.tsx'), found.join());
    assert.ok(found.includes('/team/users src/Users.tsx'), found.join());
    assert.ok(found.includes('/team/roles src/Roles.tsx'), found.join());
    assert.ok(!found.some((route) => route.startsWith('users ')), found.join());
  });

  it('nests route helpers kept in a declared array', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { layout, prefix, route } from '@react-router/dev/routes';",
          "const children = [route('users', './Users.tsx')];",
          "export default [layout('./Layout.tsx', [...prefix('admin', children)])];",
        ].join('\n'),
      },
      { path: 'app/Layout.tsx', content: '' },
      { path: 'app/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['admin/users app/Layout.tsx', 'admin/users app/Users.tsx'],
    );
  });

  it('reads a quoted stylesheet url with a space in it', () => {
    const files = [
      {
        path: 'src/fonts.css',
        content:
          "@import url('./base sheet.css');\n@font-face { src: url('./Open Sans.woff2'); }",
      },
      { path: 'src/base sheet.css', content: '' },
      { path: 'src/Open Sans.woff2', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/base sheet.css', 'src/Open Sans.woff2'],
    );
  });

  it('reads a typed array of route helpers', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { layout, route } from '@react-router/dev/routes';",
          "const children = [route('users', './Users.tsx')] satisfies RouteConfig;",
          "const more = [route('roles', './Roles.tsx')] as const;",
          "export default [layout('./Layout.tsx', [...children, ...more])];",
        ].join('\n'),
      },
      { path: 'app/Layout.tsx', content: '' },
      { path: 'app/Users.tsx', content: '' },
      { path: 'app/Roles.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        'users app/Layout.tsx',
        'users app/Users.tsx',
        'roles app/Layout.tsx',
        'roles app/Roles.tsx',
      ],
    );
  });

  it('reads route helpers spread from either branch of a condition', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { layout, route } from '@react-router/dev/routes';",
          'const kids = [',
          "  ...(enabled ? [route('users', './Users.tsx')] : []),",
          "  ...(beta && [route('roles', './Roles.tsx')]),",
          '];',
          "export default [layout('./Layout.tsx', kids)];",
        ].join('\n'),
      },
      { path: 'app/Layout.tsx', content: '' },
      { path: 'app/Users.tsx', content: '' },
      { path: 'app/Roles.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        'users app/Layout.tsx',
        'users app/Users.tsx',
        'roles app/Layout.tsx',
        'roles app/Roles.tsx',
      ],
    );
  });

  it('reads no tag inside a script or style body in an HTML page', () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<script type="module" src="/src/main.ts"></script>',
          '<script>const sample = \'<img src="/logo.svg">\';</script>',
          '<style>/* <img src="/logo.svg"> */</style>',
        ].join('\n'),
      },
      { path: 'src/main.ts', content: '' },
      { path: 'public/logo.svg', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/main.ts'],
    );
  });

  it('reads helper children after an options argument', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { layout, route } from '@react-router/dev/routes';",
          'export default [',
          "  route('admin', './Admin.tsx', { id: 'admin' }, [",
          "    route('users', './Users.tsx'),",
          '  ]),',
          "  layout('./Shell.tsx', { id: 'shell' }, [route('roles', './Roles.tsx')]),",
          '];',
        ].join('\n'),
      },
      { path: 'app/Admin.tsx', content: '' },
      { path: 'app/Users.tsx', content: '' },
      { path: 'app/Shell.tsx', content: '' },
      { path: 'app/Roles.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        'admin app/Admin.tsx',
        'admin/users app/Admin.tsx',
        'admin/users app/Users.tsx',
        'roles app/Shell.tsx',
        'roles app/Roles.tsx',
      ],
    );
  });

  it('reports routes from relative() helpers as unfollowed', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { relative } from '@react-router/dev/routes';",
          'const admin = relative(import.meta.dirname);',
          "export default [admin.route('users', 'users.tsx')];",
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map(
        (entry) => `${entry.path}:${entry.line} ${entry.reason}`,
      ),
      ['app/routes.ts:2 routes from relative() helpers are not followed'],
    );
  });

  it('resolves a JSON import named without its extension', () => {
    const files = [
      { path: 'src/main.ts', content: "import data from './data';" },
      { path: 'src/data.json', content: '{}' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.from} ${edge.to}`),
      ['src/main.ts src/data.json'],
    );
  });

  it('reads child routes inside an explicit React.Fragment', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import React from 'react';",
          "import { Route } from 'react-router-dom';",
          "import Admin from './Admin';",
          "import Users from './Users';",
          'export const app = (',
          '  <Route path="/admin" element={<Admin />}>',
          '    <React.Fragment>',
          '      <Route path="users" element={<Users />} />',
          '    </React.Fragment>',
          '  </Route>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Admin.tsx', content: '' },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        '/admin src/Admin.tsx',
        '/admin/users src/Admin.tsx',
        '/admin/users src/Users.tsx',
      ],
    );
  });

  it("follows an HTML page's inline module and style block", () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<script type="module">import \'./src/main.ts\';</script>',
          "<style>@import './src/base.css'; body { background: url(/bg.png); }</style>",
          '<script type="application/json">{"x": "import \'./src/no.ts\'"}</script>',
        ].join('\n'),
      },
      { path: 'src/main.ts', content: '' },
      { path: 'src/base.css', content: '' },
      { path: 'src/no.ts', content: '' },
      { path: 'public/bg.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.to} ${edge.line}`),
      ['src/main.ts 1', 'src/base.css 2', 'public/bg.png 2'],
    );
  });

  it("follows a url in an HTML element's style attribute", () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<p>style="background: url(/no.png)"</p>',
          `<div class="hero" style="background-image: url('/hero.png')"></div>`,
        ].join('\n'),
      },
      { path: 'public/hero.png', content: '' },
      { path: 'public/no.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.to} ${edge.line}`),
      ['public/hero.png 2'],
    );
  });

  it("reads a sheet's root-relative import from the root before public", () => {
    const files = [
      {
        path: 'src/index.css',
        content: "@import '/theme.css';\nbody { background: url(/bg.png); }",
      },
      { path: 'theme.css', content: '' },
      { path: 'public/theme.css', content: '' },
      { path: 'bg.png', content: '' },
      { path: 'public/bg.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['theme.css', 'bg.png'],
    );
  });

  it('reads both components a conditional Component prop may render', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Checkout from './Checkout';",
          "import Login from './Login';",
          'export const app = (',
          '  <Route path="/checkout" Component={ready ? Checkout : Login} />',
          ');',
        ].join('\n'),
      },
      { path: 'src/Checkout.tsx', content: '' },
      { path: 'src/Login.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/checkout src/Checkout.tsx', '/checkout src/Login.tsx'],
    );
  });

  it("resolves an extensionless import in the preview's extension order", () => {
    const files = [
      { path: 'src/main.ts', content: "import Widget from './Widget';" },
      { path: 'src/Widget.js', content: '' },
      { path: 'src/Widget.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/Widget.tsx'],
    );
  });

  it('reads child routes given as an array of elements', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Layout from './Layout';",
          "import Users from './Users';",
          'export const app = (',
          '  <Route path="/admin" element={<Layout />}>',
          '    {[<Route key="users" path="users" element={<Users />} />]}',
          '  </Route>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Layout.tsx', content: '' },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        '/admin src/Layout.tsx',
        '/admin/users src/Layout.tsx',
        '/admin/users src/Users.tsx',
      ],
    );
  });

  it('reads child routes named by a declared array in JSX', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Layout from './Layout';",
          "import Users from './Users';",
          'const childRoutes = [<Route key="u" path="users" element={<Users />} />];',
          'export const app = (',
          '  <Route path="/admin" element={<Layout />}>',
          '    {childRoutes}',
          '  </Route>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Layout.tsx', content: '' },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      [
        // In source order: the child is declared first.
        '/admin/users src/Layout.tsx',
        '/admin/users src/Users.tsx',
        '/admin src/Layout.tsx',
      ],
    );
  });

  it('reads src and href on any element in an HTML page, as written', () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<iframe src="/frame.html"></iframe>',
          '<svg><use href="/icons.svg#logo"></use></svg>',
          '<a href="/about">About</a>',
        ].join('\n'),
      },
      { path: 'frame.html', content: '' },
      { path: 'public/icons.svg', content: '' },
      { path: 'about.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.from} ${edge.to}`),
      ['index.html frame.html', 'index.html public/icons.svg'],
    );
  });

  it('reads no load from a comment or string in an inline style', () => {
    const files = [
      {
        path: 'index.html',
        content: [
          '<style>',
          "/* @import './unused.css'; */",
          '.a::after { content: "url(/logo.svg)"; }',
          '</style>',
        ].join('\n'),
      },
      { path: 'unused.css', content: '' },
      { path: 'logo.svg', content: '' },
    ];
    assert.deepEqual(importGraph(files).edges, []);
  });

  it('keeps a route with no component, in its router', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, createBrowserRouter } from 'react-router-dom';",
          'export const app = <Route path="/health" />;',
          "export const router = createBrowserRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/health src/App.tsx', '/save src/App.tsx'],
    );
  });

  it('reads an HTML attribute after a quoted value holding ">"', () => {
    const files = [
      { path: 'index.html', content: '<img alt="1 > 0" src="/logo.svg">' },
      { path: 'logo.svg', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['logo.svg'],
    );
  });

  it('reads JSX child routes from an array a component declares', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Layout from './Layout';",
          "import Users from './Users';",
          'export function App() {',
          '  const kids = [<Route key="u" path="users" element={<Users />} />];',
          '  return <Route path="/admin" element={<Layout />}>{kids}</Route>;',
          '}',
        ].join('\n'),
      },
      { path: 'src/Layout.tsx', content: '' },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files)
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      [
        '/admin src/Layout.tsx',
        '/admin/users src/Layout.tsx',
        '/admin/users src/Users.tsx',
      ],
    );
  });

  it("resolves an extensionless alias in the preview's extension order", () => {
    const files = [
      {
        path: 'tsconfig.json',
        content: '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
      },
      { path: 'src/main.ts', content: "import Widget from '@/Widget';" },
      { path: 'src/Widget.js', content: '' },
      { path: 'src/Widget.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/Widget.tsx'],
    );
  });

  it('lists a route under the file of its loader or action', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { loader } from './data';",
          "import { save } from './save';",
          'export const app = <Route path="/x" element={<Page />} loader={loader} />;',
          "export const routes = [{ path: '/y', Component: Page, action: save }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/data.ts', content: '' },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/data.ts', 'src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/data.ts', '/y src/save.ts'],
    );
  });

  it('lists a route under what an inline loader imports or calls', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { fetchUsers } from './api';",
          'export const app = (',
          '  <>',
          '    <Route path="/x" element={<Page />} loader={() => import(\'./data\').then((m) => m.load())} />',
          '    <Route path="/y" element={<Page />} loader={() => fetchUsers()} />',
          '  </>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/data.ts', content: '' },
      { path: 'src/api.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/data.ts', 'src/api.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/data.ts', '/y src/api.ts'],
    );
  });

  it('lists a route under either loader a condition picks', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { newLoader } from './new';",
          "import { oldLoader } from './old';",
          'const useNew = true;',
          'export const app = (',
          '  <Route path="/x" element={<Page />} loader={useNew ? newLoader : oldLoader} />',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/new.ts', content: '' },
      { path: 'src/old.ts', content: '' },
    ];
    for (const target of ['src/new.ts', 'src/old.ts'])
      assert.deepEqual(
        dependentsOf(files, [target]).routes.map(
          (route) => `${route.path} ${route.file}`,
        ),
        [`/x ${target}`],
      );
  });

  it('does not read a name an inline loader binds itself as an import', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { load, save } from './unused';",
          'export const app = (',
          '  <>',
          '    <Route path="/x" element={<Page />} loader={(load) => load()} />',
          '    <Route path="/y" element={<Page />} action={() => { const save = 1; return save; }} />',
          '  </>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/unused.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/unused.ts']).routes, []);
  });

  it('shadows a name only inside the inline loader scope that binds it', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { fetchUsers } from './api';",
          "import { save } from './save';",
          'export const app = (',
          '  <>',
          '    <Route path="/x" element={<Page />} loader={() => { fetchUsers(); return [1].map((fetchUsers) => fetchUsers()); }} />',
          '    <Route path="/y" element={<Page />} action={() => { { const save = 1; } return save(); }} />',
          '  </>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/api.ts', content: '' },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts', 'src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/api.ts', '/y src/save.ts'],
    );
  });

  it('reads the fields a route object spreads in', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import Users from './Users';",
          "import { loadAdmin } from './admin';",
          "const shared = { loader: loadAdmin, children: [{ path: 'users', Component: Users }] };",
          "export const routes = [{ path: '/admin', ...shared }];",
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
      { path: 'src/admin.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Users.tsx', 'src/admin.ts'])
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      [
        '/admin src/admin.ts',
        '/admin/users src/Users.tsx',
        '/admin/users src/admin.ts',
      ],
    );
  });

  it('does not read an outer child array a nearer name shadows', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import A from './A';",
          "import { makeRoutes } from './make';",
          'const kids = [<Route key="a" path="a" element={<A />} />];',
          'export const One = () => <Route path="/one">{kids}</Route>;',
          'export function Two() {',
          '  const kids = makeRoutes();',
          '  return <Route path="/two">{kids}</Route>;',
          '}',
          'export const Three = ({ kids }) => <Route path="/three">{kids}</Route>;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/make.ts', content: '' },
    ];
    const paths = dependentsOf(files, ['src/A.tsx']).routes.map(
      (route) => route.path,
    );
    assert.ok(paths.includes('/one/a'));
    assert.ok(!paths.includes('/two/a'));
    assert.ok(!paths.includes('/three/a'));
  });

  it('reads a loader written as an object method', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import Users from './Users';",
          "import { fetchUsers } from './api';",
          "export const routes = [{ path: '/users', Component: Users, loader() { return fetchUsers(); } }];",
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
      { path: 'src/api.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/users src/api.ts'],
    );
  });

  it('does not read plain data with a path as a route', () => {
    const files = [
      {
        path: 'src/api.ts',
        content: [
          "import { save } from './save';",
          "export const endpoint = { path: '/api/users', action: save };",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/save.ts']).routes, []);
  });

  it('reads a resource route object in a file that imports a router', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { save } from './save';",
          "export const router = createBrowserRouter([{ path: '/api/users', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/api/users src/save.ts'],
    );
  });

  it('does not read a local factory named like a router as one', () => {
    const files = [
      {
        path: 'src/jobs.ts',
        content: [
          "import { createMemoryRouter } from './queue';",
          "import { save } from './save';",
          "export const jobs = createMemoryRouter([{ path: '/job', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/queue.ts', content: '' },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/save.ts']).routes, []);
  });

  it('reads a route array passed to a namespaced router factory', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import * as RR from 'react-router-dom';",
          "import { save } from './save';",
          "export const router = RR.createBrowserRouter([{ path: '/api/users', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/api/users src/save.ts'],
    );
  });

  it('lists a route under a named lazy loader beside its page', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes, createBrowserRouter } from 'react-router-dom';",
          "import { Page } from './Page';",
          "import { loadRoute } from './loadRoute';",
          'export const App = () => (',
          '  <Routes><Route path="/a" Component={Page} lazy={loadRoute} /></Routes>',
          ');',
          "export const router = createBrowserRouter([{ path: '/b', Component: Page, lazy: loadRoute }]);",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/loadRoute.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/loadRoute.ts'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/b'],
    );
  });

  it('does not read a Route a function binds itself as the router', () => {
    const files = [
      {
        path: 'src/Wizard.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import { Step } from './Step';",
          'export function Wizard({ Route }) {',
          '  return <Route path="/wizard" element={<Step />} />;',
          '}',
        ].join('\n'),
      },
      { path: 'src/Step.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/Step.tsx']).routes, []);
  });

  it('reports a router built from routes another file exports', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { routes } from './routes';",
          'export const router = createBrowserRouter(routes);',
        ].join('\n'),
      },
      {
        path: 'src/routes.ts',
        content: [
          "import { save } from './save';",
          "export const routes = [{ path: '/save', action: save }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/router.ts:3'],
    );
  });

  it('reads a resource a JSX attribute names through a constant', () => {
    const files = [
      {
        path: 'src/Frame.tsx',
        content: [
          "const frame = '/frame.html';",
          'export const Frame = () => <iframe src={frame} />;',
        ].join('\n'),
      },
      { path: 'public/frame.html', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => `${edge.from} ${edge.to}`),
      ['src/Frame.tsx public/frame.html'],
    );
  });

  it('does not read a project type named RouteObject as the router', () => {
    const files = [
      {
        path: 'src/jobs.ts',
        content: [
          "import { save } from './save';",
          'type RouteObject = { path: string; action: () => void };',
          "export const jobs: RouteObject[] = [{ path: '/job', action: save }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/save.ts']).routes, []);
  });

  it('reports a route whose children another file exports', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { Admin } from './Admin';",
          "import { children } from './adminRoutes';",
          "export const router = createBrowserRouter([{ path: '/admin', Component: Admin, children }]);",
        ].join('\n'),
      },
      { path: 'src/Admin.tsx', content: '' },
      { path: 'src/adminRoutes.ts', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/router.ts:4'],
    );
  });

  it('reports a router built from routes a function makes', () => {
    const files = [
      {
        path: 'src/router.tsx',
        content: [
          "import { Route, createBrowserRouter, createRoutesFromElements } from 'react-router-dom';",
          "import { makeRoutes } from './makeRoutes';",
          "import { Page } from './Page';",
          'export const router = createBrowserRouter(makeRoutes());',
          'const built = makeRoutes();',
          'export const second = createBrowserRouter(built);',
          'export const third = createBrowserRouter(',
          '  createRoutesFromElements(<Route path="/p" element={<Page />} />),',
          ');',
        ].join('\n'),
      },
      { path: 'src/makeRoutes.ts', content: '' },
      { path: 'src/Page.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/router.tsx:4', 'src/router.tsx:6'],
    );
  });

  it('reads a named route object inside a child array under its parent', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { Admin } from './Admin';",
          "import { Users } from './Users';",
          "const user = { path: 'users', Component: Users };",
          'const children = [user];',
          "export const router = createBrowserRouter([{ path: '/admin', Component: Admin, children }]);",
        ].join('\n'),
      },
      { path: 'src/Admin.tsx', content: '' },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Users.tsx']).routes.map((route) => route.path),
      ['/admin/users'],
    );
  });

  it('reports a route that spreads in fields from another file', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { Admin } from './Admin';",
          "import { shared } from './shared';",
          "export const router = createBrowserRouter([{ path: '/admin', Component: Admin, ...shared }]);",
        ].join('\n'),
      },
      { path: 'src/Admin.tsx', content: '' },
      { path: 'src/shared.ts', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/router.ts:4'],
    );
  });

  it('reads a route array passed to a local alias of a router factory', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { save } from './save';",
          'const makeRouter = createBrowserRouter;',
          "export const router = makeRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map((route) => route.path),
      ['/save'],
    );
  });

  it('does not read an outer child array a catch parameter shadows', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { Users } from './Users';",
          'const kids = [<Route key="u" path="users" element={<Users />} />];',
          'export function App() {',
          '  try {',
          '    return null;',
          '  } catch (kids) {',
          '    return <Routes><Route path="/admin">{kids}</Route></Routes>;',
          '  }',
          '}',
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Users.tsx'])
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      ['/admin src/App.tsx', 'users src/Users.tsx'],
    );
  });

  it('reads a route component a named function expression binds as that local', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Old';",
          'export const Wrapper = function Page() {',
          '  return <Route path="/x" Component={Page} />;',
          '};',
        ].join('\n'),
      },
      { path: 'src/Old.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Old.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/App.tsx'],
    );
  });

  it('reports a route whose children a function makes', () => {
    const files = [
      {
        path: 'src/router.tsx',
        content: [
          "import { Route, Routes, createBrowserRouter } from 'react-router-dom';",
          "import { Admin } from './Admin';",
          "import { makeRoutes } from './makeRoutes';",
          "export const router = createBrowserRouter([{ path: '/admin', Component: Admin, children: makeRoutes() }]);",
          'export const App = () => (',
          '  <Routes><Route path="/team" element={<Admin />}>{makeRoutes()}{null}</Route></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Admin.tsx', content: '' },
      { path: 'src/makeRoutes.ts', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/router.tsx:4', 'src/router.tsx:6'],
    );
  });

  it('does not read a factory a function parameter shadows as the router', () => {
    const files = [
      {
        path: 'src/jobs.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { save } from './save';",
          'export const router = createBrowserRouter([]);',
          'export function configure(createBrowserRouter) {',
          "  return createBrowserRouter([{ path: '/job', action: save }]);",
          '}',
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/save.ts']).routes, []);
  });

  it('reads a route under the component an inline Component renders', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import { Page } from './Page';",
          "import { theme } from './theme';",
          'export const App = () => <Route path="/x" Component={() => <Page tone="calm" />} />;',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/theme.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Page.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Page.tsx'],
    );
    assert.deepEqual(dependentsOf(files, ['src/theme.ts']).routes, []);
  });

  it('reads a route component under a top-level alias of its import', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import A from './A';",
          "import B from './B';",
          'const PageA = A;',
          'const PageB = B;',
          'export const App = () => (',
          '  <Routes><Route path="/a" element={<PageA />} /><Route path="/b" Component={PageB} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx', 'src/B.tsx'])
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      ['/a src/A.tsx', '/b src/B.tsx'],
    );
  });

  it('reads a route array passed to a router factory loaded with require', () => {
    const files = [
      {
        path: 'src/router.js',
        content: [
          "const { createBrowserRouter: makeRouter } = require('react-router-dom');",
          "const ReactRouter = require('react-router');",
          "import { save } from './save';",
          "import { load } from './load';",
          "exports.router = makeRouter([{ path: '/save', action: save }]);",
          "exports.other = ReactRouter.createMemoryRouter([{ path: '/load', loader: load }]);",
        ].join('\n'),
      },
      { path: 'src/save.js', content: '' },
      { path: 'src/load.js', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.js', 'src/load.js'])
        .routes.map((route) => route.path)
        .sort(),
      ['/load', '/save'],
    );
  });

  it('does not read a name a switch case declares as the import', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import { Page } from './Page';",
          'export const App = ({ mode }) => (',
          '  <Route',
          '    path="/x"',
          '    Component={() => {',
          '      switch (mode) {',
          '        default:',
          '          const Page = () => null;',
          '          return <Page />;',
          '      }',
          '    }}',
          '  />',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Page.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/App.tsx'],
    );
  });

  it('does not read a route helper a function parameter shadows', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { index, route } from '@react-router/dev/routes';",
          "export default [index('routes/home.tsx')];",
          'export function plugin(route) {',
          "  return route('/fake', 'routes/page.tsx');",
          '}',
        ].join('\n'),
      },
      { path: 'app/routes/home.tsx', content: '' },
      { path: 'app/routes/page.tsx', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.routes.map((route) => route.path),
      ['(index)'],
    );
    assert.deepEqual(dependentsOf(files, ['app/routes/page.tsx']).routes, []);
  });

  it('reads a route component a CommonJS require binds', () => {
    const files = [
      {
        path: 'src/App.jsx',
        content: [
          "const { Route, Routes } = require('react-router-dom');",
          "const A = require('./A');",
          "const { B } = require('./B');",
          'exports.App = () => (',
          '  <Routes><Route path="/a" element={<A />} /><Route path="/b" Component={B} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.jsx', content: '' },
      { path: 'src/B.jsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.jsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/a src/A.jsx'],
    );
  });

  it('reads a child route a constant holds under its parent', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { User } from './User';",
          'const user = <Route path="users" Component={User} />;',
          'export const App = () => (',
          '  <Routes><Route path="/admin">{user}</Route></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/User.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/User.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/admin/users src/User.tsx'],
    );
  });

  it('reads a route under the component a factory wraps', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import { withAuth } from './withAuth';",
          "import { Page } from './Page';",
          "import { Other } from './Other';",
          'export const App = () => (',
          '  <><Route path="/x" Component={withAuth(Page)} /><Route path="/y" Component={Other} /></>',
          ');',
        ].join('\n'),
      },
      { path: 'src/withAuth.tsx', content: '' },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/Other.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Page.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Page.tsx'],
    );
  });

  it('reads a route component a require binds through a member', () => {
    const files = [
      {
        path: 'src/App.jsx',
        content: [
          "const { Route, Routes } = require('react-router-dom');",
          "const A = require('./A').default;",
          "const B = require('./B').default;",
          'exports.App = () => (',
          '  <Routes><Route path="/a" element={<A />} /><Route path="/b" element={<B />} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.jsx', content: '' },
      { path: 'src/B.jsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.jsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/a src/A.jsx'],
    );
  });

  it('follows a style attribute after a quoted greater-than sign', () => {
    const files = [
      {
        path: 'index.html',
        content: `<div title="1 > 0" style="background:url('/hero.png')"></div>`,
      },
      { path: 'public/hero.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['public/hero.png'],
    );
  });

  it('reads routes a children prop nests under their parent', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { User } from './User';",
          "import { more } from './more';",
          'const kids = [<Route key="u" path="users" Component={User} />];',
          'export const App = () => (',
          '  <Routes><Route path="/admin" children={kids} /><Route path="/team" children={more} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/User.tsx', content: '' },
      { path: 'src/more.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/User.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/admin/users src/User.tsx', '/team src/App.tsx'],
    );
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/App.tsx:6'],
    );
  });

  it('lists a route under a lazy component a named loader imports', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "const loadA = () => import('./A');",
          "const loadB = () => import('./B');",
          'const A = lazy(loadA);',
          'const B = lazy(loadB);',
          'export const App = () => (',
          '  <Routes><Route path="/a" element={<A />} /><Route path="/b" element={<B />} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/a src/A.tsx'],
    );
  });

  it('reports a route-config helper whose children another file exports', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { route } from '@react-router/dev/routes';",
          "import { children } from './children';",
          "export default [route('admin', 'routes/admin.tsx', children), route('none', 'routes/none.tsx', [])];",
        ].join('\n'),
      },
      { path: 'app/children.ts', content: '' },
      { path: 'app/routes/admin.tsx', content: '' },
      { path: 'app/routes/none.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['app/routes.ts:3'],
    );
  });

  it('reads a route array passed to a factory through a namespace alias', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import * as RR from 'react-router-dom';",
          "import { save } from './save';",
          'const Router = RR;',
          "export const router = Router.createBrowserRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map((route) => route.path),
      ['/save'],
    );
  });

  it('reads a route under what a named local handler calls', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { fetchA } from './fetchA';",
          "import { fetchB } from './fetchB';",
          'const loadA = () => fetchA();',
          'const loadB = () => fetchB();',
          "export const router = createBrowserRouter([{ path: '/a', loader: loadA }, { path: '/b', loader: loadB }]);",
        ].join('\n'),
      },
      { path: 'src/fetchA.ts', content: '' },
      { path: 'src/fetchB.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/fetchA.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/a src/fetchA.ts'],
    );
  });

  it('reads a route through an alias of a route-config helper', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { route } from '@react-router/dev/routes';",
          'const makeRoute = route;',
          "export default [makeRoute('x', 'routes/x.tsx')];",
        ].join('\n'),
      },
      { path: 'app/routes/x.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['app/routes/x.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['x app/routes/x.tsx'],
    );
  });

  it('reports routes a relative helper adds through an alias', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { relative } from '@react-router/dev/routes';",
          'const scope = relative;',
          'const admin = scope(import.meta.dirname);',
          "export default [admin.route('x', 'routes/x.tsx')];",
        ].join('\n'),
      },
      { path: 'app/routes/x.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['app/routes.ts:3'],
    );
  });

  it('reads a route under a component a JSX prop renders', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Suspense } from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "import { Loading } from './Loading';",
          "import { Page } from './Page';",
          "import { Other } from './Other';",
          'export const App = () => (',
          '  <Routes><Route path="/x" element={<Suspense fallback={<Loading />}><Page /></Suspense>} /><Route path="/y" element={<Other />} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Loading.tsx', content: '' },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/Other.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Loading.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Loading.tsx'],
    );
  });

  it('reads a route under what a named function declaration calls', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { fetchA } from './fetchA';",
          "import { fetchB } from './fetchB';",
          'function loadA() { return fetchA(); }',
          'function loadB() { return fetchB(); }',
          "export const router = createBrowserRouter([{ path: '/a', loader: loadA }, { path: '/b', loader: loadB }]);",
        ].join('\n'),
      },
      { path: 'src/fetchA.ts', content: '' },
      { path: 'src/fetchB.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/fetchA.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/a src/fetchA.ts'],
    );
  });

  it('follows each file a conditional resource attribute may load', () => {
    const files = [
      {
        path: 'src/Hero.tsx',
        content: [
          "import logo from './logo.png';",
          'export const Hero = ({ featured, name, src }) => (',
          "  <><img src={featured ? '/a.png' : '/b.png'} /><img src={`/img/${name}.png`} /><img src={src} /><img src={logo} /></>",
          ');',
        ].join('\n'),
      },
      { path: 'src/logo.png', content: '' },
      { path: 'public/a.png', content: '' },
      { path: 'public/b.png', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(graph.edges.map((edge) => edge.to).sort(), [
      'public/a.png',
      'public/b.png',
      'src/logo.png',
    ]);
    assert.deepEqual(
      graph.unfollowed.map((each) => `${each.path}:${each.line}`),
      ['src/Hero.tsx:3'],
    );
  });

  it('reads a route through a local alias of Route', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { Jobs } from './Jobs';",
          'const R = Route;',
          'export const App = () => <Routes><R path="/jobs" Component={Jobs} /></Routes>;',
        ].join('\n'),
      },
      { path: 'src/Jobs.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Jobs.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/jobs src/Jobs.tsx'],
    );
  });

  it('reads a recursive named handler under only what it calls', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { fetchA } from './fetchA';",
          "import { other } from './other';",
          'function loadA() { return retry ? loadA() : fetchA(); }',
          "export const router = createBrowserRouter([{ path: '/a', loader: loadA }, { path: '/o', loader: other }]);",
        ].join('\n'),
      },
      { path: 'src/fetchA.ts', content: '' },
      { path: 'src/other.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/other.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/o src/other.ts'],
    );
  });

  it('does not read a Route a CommonJS destructure binds as the router', () => {
    const files = [
      {
        path: 'src/App.jsx',
        content: [
          "const { Route } = require('./wizard');",
          "const { Page } = require('./Page');",
          'exports.App = () => <Route path="/step" Component={Page} />;',
        ].join('\n'),
      },
      { path: 'src/wizard.jsx', content: '' },
      { path: 'src/Page.jsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/Page.jsx']).routes, []);
  });

  it('reads a route element stored in a local constant', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes, createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          'const a = <A />;',
          'const b = <B />;',
          'export const App = () => (',
          '  <Routes><Route path="/a" element={a} /><Route path="/b" element={b} /></Routes>',
          ');',
          "export const router = createBrowserRouter([{ path: '/c', element: a }, { path: '/d', element: b }]);",
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/c'],
    );
  });

  it('follows a named route lazy loader to its import', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes, createBrowserRouter } from 'react-router-dom';",
          "const loadA = () => import('./A');",
          "const loadB = () => import('./B');",
          'export const App = () => (',
          '  <Routes><Route path="/a" lazy={loadA} /><Route path="/b" lazy={loadB} /></Routes>',
          ');',
          "export const router = createBrowserRouter([{ path: '/c', lazy: loadA }, { path: '/d', lazy: loadB }]);",
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/c'],
    );
  });

  it('reports a helper child list call that is no route helper', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { route } from '@react-router/dev/routes';",
          "import { makeRoutes } from './make';",
          'export default [',
          "  route('admin', 'routes/admin.tsx', [...makeRoutes()]),",
          "  route('users', 'routes/users.tsx', [route('list', 'routes/list.tsx')]),",
          '];',
        ].join('\n'),
      },
      { path: 'app/make.ts', content: '' },
      { path: 'app/routes/admin.tsx', content: '' },
      { path: 'app/routes/users.tsx', content: '' },
      { path: 'app/routes/list.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.path}:${each.line}`),
      ['app/routes.ts:4'],
    );
  });

  it('reads a Route a project barrel re-exports from the router', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: "export { Route, Routes } from 'react-router-dom';",
      },
      { path: 'src/nav.ts', content: "export * from './router';" },
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from './nav';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <Routes><Route path="/a" element={<A />} /><Route path="/b" element={<B />} /></Routes>',
          ');',
        ].join('\n'),
      },
      {
        path: 'src/Wizard.tsx',
        content: [
          "import { Route } from './Steps';",
          "import { A } from './A';",
          'export const Wizard = () => <Route path="/w" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/Steps.tsx', content: 'export const Route = () => null;' },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('follows a route handler a factory wraps', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { withAuth } from './auth';",
          "import { save } from './save';",
          "import { Page } from './Page';",
          "export const router = createBrowserRouter([{ path: '/save', Component: Page, action: withAuth(save) }, { path: '/other', Component: Page }]);",
        ].join('\n'),
      },
      { path: 'src/auth.ts', content: '' },
      { path: 'src/save.ts', content: '' },
      { path: 'src/Page.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map((route) => route.path),
      ['/save'],
    );
  });

  it('reads a Route a project barrel renames', () => {
    const files = [
      {
        path: 'src/router.ts',
        content:
          "export { Route as RouterRoute, Routes } from 'react-router-dom';",
      },
      {
        path: 'src/nav.ts',
        content: "export { RouterRoute as NavRoute } from './router';",
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Routes, RouterRoute } from './router';",
          "import { NavRoute as R } from './nav';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <Routes><RouterRoute path="/a" Component={A} /><R path="/b" Component={B} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx', 'src/B.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/b'],
    );
  });

  it('reads an inline lazy component as the route page', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "import { Route, Routes, createBrowserRouter } from 'react-router-dom';",
          'export const App = () => (',
          '  <Routes>',
          '    <Route path="/a" Component={lazy(() => import(\'./A\'))} />',
          '    <Route path="/b" Component={lazy(() => import(\'./B\'))} />',
          '  </Routes>',
          ');',
          "export const router = createBrowserRouter([{ path: '/c', Component: lazy(() => import('./A')) }, { path: '/d', Component: lazy(() => import('./B')) }]);",
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/c'],
    );
  });

  it('reads a router factory a project barrel re-exports', () => {
    const files = [
      {
        path: 'src/lib.ts',
        content:
          "export { createBrowserRouter as makeRouter } from 'react-router-dom';",
      },
      {
        path: 'src/router.ts',
        content: [
          "import { makeRouter } from './lib';",
          "import * as lib from './lib';",
          "import { save } from './save';",
          "import { remove } from './remove';",
          "export const router = makeRouter([{ path: '/save', action: save }]);",
          "export const other = lib.makeRouter([{ path: '/remove', action: remove }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
      { path: 'src/remove.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts', 'src/remove.ts'])
        .routes.map((route) => route.path)
        .sort(),
      ['/remove', '/save'],
    );
  });

  it('reads a route element a factory call makes', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import React from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <Routes><Route path="/a" element={React.createElement(A)} /><Route path="/b" element={React.createElement(B)} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('does not read a commented-out router re-export', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "// export * from 'react-router-dom';",
          'const note = "export { Route } from \'react-router-dom\'";',
          'export const Route = () => null;',
        ].join('\n'),
      },
      {
        path: 'src/Wizard.tsx',
        content: [
          "import { Route } from './nav';",
          "import { A } from './A';",
          'export const Wizard = () => <Route path="/w" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('follows a named loader inside an inline lazy component', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "const loadA = () => import('./A');",
          "const loadB = () => import('./B');",
          'export const App = () => (',
          '  <Routes><Route path="/a" Component={lazy(loadA)} /><Route path="/b" Component={lazy(loadB)} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads a RouteObject type a project barrel re-exports', () => {
    const files = [
      {
        path: 'src/types.ts',
        content: [
          "export type { RouteObject } from 'react-router-dom';",
          "export { type RouteObject as Page } from 'react-router-dom';",
        ].join('\n'),
      },
      {
        path: 'src/routes.ts',
        content: [
          "import type { RouteObject, Page } from './types';",
          "import { save } from './save';",
          "import { remove } from './remove';",
          "export const routes: RouteObject[] = [{ path: '/save', action: save }];",
          "export const more: Page[] = [{ path: '/remove', action: remove }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
      { path: 'src/remove.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts', 'src/remove.ts'])
        .routes.map((route) => route.path)
        .sort(),
      ['/remove', '/save'],
    );
  });

  it("lets a barrel's own Route hide the router's from export *", () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "export * from 'react-router-dom';",
          "export { Route } from './wizard';",
        ].join('\n'),
      },
      { path: 'src/more.ts', content: "export * from './nav';" },
      { path: 'src/wizard.tsx', content: 'export const Route = () => null;' },
      {
        path: 'src/Wizard.tsx',
        content: [
          "import { Route } from './nav';",
          "import { Route as Step } from './more';",
          "import { A } from './A';",
          'export const Wizard = () => <><Route path="/w" element={<A />} /><Step path="/s" element={<A />} /></>;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('reads a route hydration fallback as what the route renders', () => {
    const files = [
      {
        path: 'src/router.tsx',
        content: [
          "import { Route, createBrowserRouter } from 'react-router-dom';",
          "import { Page } from './Page';",
          "import { Skeleton } from './Skeleton';",
          "import { Spinner } from './Spinner';",
          'export const jsx = <Route path="/a" Component={Page} HydrateFallback={Skeleton} />;',
          "export const router = createBrowserRouter([{ path: '/b', Component: Page, hydrateFallbackElement: <Spinner /> }, { path: '/c', Component: Page }]);",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/Skeleton.tsx', content: '' },
      { path: 'src/Spinner.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Skeleton.tsx', 'src/Spinner.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/b'],
    );
  });

  it('reads a Route a barrel imports and exports in two statements', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "import { Route, Routes as Switch } from 'react-router-dom';",
          'export { Route as NavRoute, Switch };',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { NavRoute, Switch } from './nav';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <Switch><NavRoute path="/a" element={<A />} /><NavRoute path="/b" element={<B />} /></Switch>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('expands a component a stored factory call wraps', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { withAuth } from './auth';",
          "import { A } from './A';",
          "import { B } from './B';",
          'const PageA = withAuth(A);',
          'const PageB = withAuth(B);',
          'export const App = () => (',
          '  <Routes><Route path="/a" Component={PageA} /><Route path="/b" element={<PageB />} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/auth.ts', content: '' },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads a route object that renders only a hydration fallback', () => {
    const files = [
      {
        path: 'src/routes.ts',
        content: [
          "import { Skeleton } from './Skeleton';",
          "export const loading = { path: '/loading', HydrateFallback: Skeleton };",
        ].join('\n'),
      },
      { path: 'src/Skeleton.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Skeleton.tsx']).routes.map(
        (route) => route.path,
      ),
      ['/loading'],
    );
  });

  it('expands both components a stored conditional picks between', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { C } from './C';",
          'const enabled = true;',
          'const PageA = enabled ? A : B;',
          'const PageC = enabled && C;',
          'export const App = () => (',
          '  <Routes><Route path="/a" element={<PageA />} /><Route path="/c" Component={PageC} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/C.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/B.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/C.tsx']).routes.map((route) => route.path),
      ['/c'],
    );
  });

  it('reads Route through a namespace a barrel re-exports', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: "export * as RR from 'react-router-dom';",
      },
      {
        path: 'src/router.ts',
        content: [
          "import * as Router from 'react-router-dom';",
          'export { Router };',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { RR } from './nav';",
          "import { Router } from './router';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <RR.Routes><RR.Route path="/a" element={<A />} /><Router.Route path="/b" element={<B />} /></RR.Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/B.tsx']).routes.map((route) => route.path),
      ['/b'],
    );
  });

  it('reads a route array passed to a factory destructured from a namespace', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import * as RR from 'react-router-dom';",
          "import { save } from './save';",
          'const { createBrowserRouter: makeRouter } = RR;',
          "export const router = makeRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map((route) => route.path),
      ['/save'],
    );
  });

  it('reads a component a stored createElement call makes', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import React from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          'const pageA = React.createElement(A);',
          'const pageB = React.createElement(B);',
          'export const App = () => (',
          '  <Routes><Route path="/a" element={pageA} /><Route path="/b" element={pageB} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads router exports a require call selects by member', () => {
    const files = [
      {
        path: 'src/router.jsx',
        content: [
          "import { save } from './save';",
          "import { A } from './A';",
          "const R = require('react-router-dom').Route;",
          "const makeRouter = require('react-router-dom').createBrowserRouter;",
          'export const app = <R path="/a" element={<A />} />;',
          "export const router = makeRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map((route) => route.path),
      ['/save'],
    );
  });

  it('lists a route under the file of its shouldRevalidate', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { revalidate } from './revalidate';",
          'export const app = <Route path="/x" element={<Page />} shouldRevalidate={revalidate} />;',
          "export const routes = [{ path: '/y', Component: Page, shouldRevalidate: revalidate }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/revalidate.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/revalidate.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/revalidate.ts', '/y src/revalidate.ts'],
    );
  });

  it('hides a Route a barrel exports as a later declarator', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "import { makeWizard } from './wizard';",
          "export * from 'react-router-dom';",
          'export const Wizard = makeWizard(),',
          '  Route = Wizard;',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from './nav';",
          "import { A } from './A';",
          'export const App = () => <Route path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/wizard.ts', content: '' },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('reads a Route a barrel exports as its default', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: "export { Route as default } from 'react-router-dom';",
      },
      {
        path: 'src/App.tsx',
        content: [
          "import R from './nav';",
          "import { A } from './A';",
          'export const App = () => <R path="/a" Component={A} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it("does not read a barrel's own Route through a namespace import", () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "import { Wizard } from './wizard';",
          "export * from 'react-router-dom';",
          'export const Route = Wizard;',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import * as nav from './nav';",
          "import { A } from './A';",
          'export const App = () => <nav.Route path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/wizard.ts', content: '' },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('reads the page an object-method Component renders', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import { A } from './A';",
          "import { B } from './B';",
          'export const routes = [',
          "  { path: '/a', Component() { return <A />; } },",
          "  { path: '/b', Component() { return <B />; } },",
          '];',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('lists a route under the file of its middleware', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { auth } from './auth';",
          'export const app = <Route path="/x" element={<Page />} middleware={[auth]} />;',
          "export const routes = [{ path: '/y', Component: Page, middleware: [auth] }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/auth.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/auth.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/auth.ts', '/y src/auth.ts'],
    );
  });

  it('settles a name two star exports give different origins', () => {
    const files = [
      {
        path: 'src/a.ts',
        content: "export { Route } from 'react-router-dom';",
      },
      {
        path: 'src/b.ts',
        content: "export { RouterProvider as Route } from 'react-router-dom';",
      },
      {
        path: 'src/nav.ts',
        content: ["export * from './a';", "export * from './b';"].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from './nav';",
          "import { A } from './A';",
          'export const App = () => <Route path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('lists a route under a module its middleware imports dynamically', () => {
    const files = [
      {
        path: 'src/routes.ts',
        content: [
          "import { Page } from './Page';",
          "const loadAuth = () => import('./auth');",
          'export const routes = [',
          "  { path: '/x', Component: Page, middleware: [async () => import('./auth')] },",
          "  { path: '/y', Component: Page, middleware: [loadAuth] },",
          '];',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/auth.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/auth.ts']).routes.map((route) => route.path),
      ['/x', '/y'],
    );
  });

  it('lists a route under what its handle uses', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import { crumb } from './crumb';",
          "import { Title } from './Title';",
          'export const app = <Route path="/x" element={<Page />} handle={crumb} />;',
          "export const routes = [{ path: '/y', Component: Page, handle: { title: 'Y', crumb() { return <Title />; } } }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/crumb.ts', content: '' },
      { path: 'src/Title.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/crumb.ts', 'src/Title.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/crumb.ts', '/y src/Title.tsx'],
    );
  });

  it('reads a route object with statically computed keys', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { Account } from './Account';",
          "export const router = createBrowserRouter([{ ['path']: '/account', [`Component`]: Account }]);",
        ].join('\n'),
      },
      { path: 'src/Account.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Account.tsx']).routes.map(
        (route) => route.path,
      ),
      ['/account'],
    );
  });

  it('lists a route under an element its handle stores', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import { Page } from './Page';",
          "import { Crumb } from './Crumb';",
          "export const routes = [{ path: '/x', Component: Page, handle: { crumb: <Crumb /> } }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/Crumb.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Crumb.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Crumb.tsx'],
    );
  });

  it('lists a route under the middleware a stored array holds', () => {
    const files = [
      {
        path: 'src/routes.ts',
        content: [
          "import { Page } from './Page';",
          "import { auth } from './auth';",
          "import { pay } from './pay';",
          'const admin = [auth];',
          'const billing = [pay];',
          'export const routes = [',
          "  { path: '/admin', Component: Page, middleware: admin },",
          "  { path: '/billing', Component: Page, middleware: billing },",
          '];',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/auth.ts', content: '' },
      { path: 'src/pay.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/auth.ts']).routes.map((route) => route.path),
      ['/admin'],
    );
  });

  it('reads an imported element a route renders as is', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import { adminElement } from './admin';",
          "import { userElement } from './user';",
          'export const App = () => (',
          '  <Routes><Route path="/admin" element={adminElement} /><Route path="/user" element={userElement} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/admin.tsx', content: '' },
      { path: 'src/user.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/admin.tsx']).routes.map((route) => route.path),
      ['/admin'],
    );
  });

  it('hides a Route a barrel exports by destructuring', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "import { widgets } from './widgets';",
          "export * from 'react-router-dom';",
          'export const { Route, Step: [First] } = widgets;',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from './nav';",
          "import { A } from './A';",
          'export const App = () => <Route path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/widgets.ts', content: '' },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/A.tsx']).routes, []);
  });

  it('follows Vite aliases with plain keys and find/replacement entries', () => {
    const files = [
      {
        path: 'vite.config.ts',
        content: [
          "import path from 'node:path';",
          'export default {',
          '  resolve: {',
          "    alias: { utils: path.resolve(__dirname, './src/utils') },",
          '  },',
          '};',
        ].join('\n'),
      },
      {
        path: 'other/vite.config.ts',
        content:
          "export default { resolve: { alias: [{ find: '~', replacement: '/src' }] } };",
      },
      { path: 'src/utils/button.ts', content: '' },
      { path: 'src/card.ts', content: '' },
      {
        path: 'src/App.tsx',
        content: [
          "import { button } from 'utils/button';",
          "import { card } from '~/card';",
          'export const app = [button, card];',
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/utils/button.ts', 'src/card.ts']).direct.map(
        (each) => each.imports,
      ),
      ['src/utils/button.ts', 'src/card.ts'],
    );
  });

  it('follows a Vite alias imported by its exact name', () => {
    const files = [
      {
        path: 'vite.config.ts',
        content:
          "export default { resolve: { alias: { utils: '/src/utils' } } };",
      },
      { path: 'src/utils/index.ts', content: '' },
      { path: 'src/utils-extra.ts', content: '' },
      {
        path: 'src/App.tsx',
        content: [
          "import helpers from 'utils';",
          "import extra from 'utils-extra';",
          'export const app = [helpers, extra];',
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      dependentsOf(files, [
        'src/utils/index.ts',
        'src/utils-extra.ts',
      ]).direct.map((each) => each.imports),
      ['src/utils/index.ts'],
    );
  });

  it('lists a route under what a stored handle object holds', () => {
    const files = [
      {
        path: 'src/routes.tsx',
        content: [
          "import { Page } from './Page';",
          "import { CrumbA } from './CrumbA';",
          "import { CrumbB } from './CrumbB';",
          'const a = { crumb: CrumbA };',
          'const b = { crumb: <CrumbB /> };',
          'export const routes = [',
          "  { path: '/a', Component: Page, handle: a },",
          "  { path: '/b', Component: Page, handle: b },",
          '];',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/CrumbA.tsx', content: '' },
      { path: 'src/CrumbB.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/CrumbA.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/CrumbB.tsx']).routes.map((route) => route.path),
      ['/b'],
    );
  });

  it('reads a Route a barrel imports and exports as its default', () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "import { Route } from 'react-router-dom';",
          'export default Route;',
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import R from './nav';",
          "import { Page } from './Page';",
          'export const App = () => <R path="/x" Component={Page} />;',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Page.tsx']).routes.map((route) => route.path),
      ['/x'],
    );
  });

  it("does not read a barrel's own router factory through a namespace", () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          "export * from 'react-router-dom';",
          'export function createBrowserRouter(items: unknown[]) { return items; }',
          'export type RouteObject = { path: string };',
        ].join('\n'),
      },
      {
        path: 'src/jobs.ts',
        content: [
          "import * as nav from './nav';",
          "import { save } from './save';",
          "export const jobs = nav.createBrowserRouter([{ path: '/job', action: save }]);",
          "export const more: nav.RouteObject[] = [{ path: '/more', action: save }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/save.ts']).routes, []);
  });

  it('reads a tsconfig path without a star as that name alone', () => {
    const files = [
      {
        path: 'tsconfig.json',
        content: '{"compilerOptions":{"paths":{"lib":["src/lib"]}}}',
      },
      {
        path: 'src/main.ts',
        content: "import { a } from 'lib';\nimport { b } from 'lib/foo';",
      },
      { path: 'src/lib/index.ts', content: '' },
      { path: 'src/lib/foo.ts', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/lib/index.ts'],
    );
  });

  it('reads a member of an imported module a route renders as is', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import * as admin from './admin';",
          "import * as billing from './billing';",
          'const billingPage = billing.element;',
          'export const App = () => (',
          '  <Routes><Route path="/admin" element={admin.element} /><Route path="/billing" element={billingPage} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/admin.tsx', content: '' },
      { path: 'src/billing.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/admin.tsx']).routes.map((route) => route.path),
      ['/admin'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/billing.tsx']).routes.map(
        (route) => route.path,
      ),
      ['/billing'],
    );
  });

  it("follows a barrel's default through another barrel's default", () => {
    const files = [
      {
        path: 'src/first.ts',
        content: "export { Route as default } from 'react-router-dom';",
      },
      {
        path: 'src/second.ts',
        content: "import R from './first';\nexport default R;",
      },
      {
        path: 'src/App.tsx',
        content: [
          "import R from './second';",
          "import { A } from './A';",
          'export const App = () => <R path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it("keeps the router's Route beside a type a barrel names Route", () => {
    const files = [
      {
        path: 'src/nav.ts',
        content: [
          'export type Route = { path: string };',
          'export interface createBrowserRouter { x: number }',
          "export * from 'react-router-dom';",
        ].join('\n'),
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from './nav';",
          "import { A } from './A';",
          'export const App = () => <Route path="/a" element={<A />} />;',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads a bracketed member of an imported module a route renders', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import * as pages from './pages';",
          "import * as billing from './billing';",
          'export const App = () => (',
          '  <Routes><Route path="/" element={pages[\'Home\']} /><Route path="/billing" element={billing[\'element\']} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/pages.tsx', content: '' },
      { path: 'src/billing.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/pages.tsx']).routes.map((route) => route.path),
      ['/'],
    );
  });

  it('follows a Vite alias whose find is an anchored RegExp', () => {
    const files = [
      {
        path: 'vite.config.ts',
        content:
          "export default { resolve: { alias: [{ find: /^~\\//, replacement: '/src/' }, { find: /^env$/, replacement: '/src/env.ts' }] } };",
      },
      { path: 'src/button.ts', content: '' },
      { path: 'src/env.ts', content: '' },
      { path: 'src/env.ts/x.ts', content: '' },
      {
        path: 'src/App.tsx',
        content: [
          "import { button } from '~/button';",
          "import { env } from 'env';",
          "import { x } from 'env/x';",
          'export const app = [button, env, x];',
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      importGraph(files)
        .edges.map((edge) => edge.to)
        .sort(),
      ['src/button.ts', 'src/env.ts'],
    );
  });

  it('reports a URL a stylesheet variable holds as unfollowed', () => {
    const files = [
      {
        path: 'src/card.scss',
        content: [
          "$hero: '/hero.png';",
          '.card { background: url($hero); }',
          '.wide { background: url("#{$base}/wide.png"); }',
        ].join('\n'),
      },
      { path: 'public/hero.png', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).unfollowed.map((each) => `${each.line} ${each.text}`),
      ['2 url($hero)', '3 url("#{$base}/wide.png")'],
    );
  });

  it('reports a Less import a variable holds as unfollowed', () => {
    const files = [
      {
        path: 'src/app.less',
        content: [
          "@theme: './theme.less';",
          '@import @theme;',
          '@import (reference) "@{dir}/base.less";',
          "@import './theme.less';",
        ].join('\n'),
      },
      { path: 'src/theme.less', content: '' },
    ];
    const graph = importGraph(files);
    assert.deepEqual(
      graph.unfollowed.map((each) => each.line),
      [2, 3],
    );
    assert.deepEqual(
      graph.edges.map((edge) => edge.to),
      ['src/theme.less'],
    );
  });

  it('reads a bracketed member a route names as its Component', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route, Routes } from 'react-router-dom';",
          "import * as pages from './pages';",
          "import * as billing from './billing';",
          'export const App = () => (',
          '  <Routes><Route path="/" Component={pages[\'Home\']} /><Route path="/billing" Component={billing[\'Page\']} /></Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/pages.tsx', content: '' },
      { path: 'src/billing.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/pages.tsx']).routes.map((route) => route.path),
      ['/'],
    );
  });

  it('reads a bracketed member as a route handler and a factory argument', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import React from 'react';",
          "import { Route, Routes } from 'react-router-dom';",
          "import * as api from './api';",
          "import * as pages from './pages';",
          "import * as billing from './billing';",
          "import { Page } from './Page';",
          'export const App = () => (',
          '  <Routes>',
          '    <Route path="/a" element={<Page />} loader={api[\'load\']} />',
          '    <Route path="/" element={React.createElement(pages[\'Home\'])} />',
          '    <Route path="/billing" element={React.createElement(billing[\'Page\'])} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/api.ts', content: '' },
      { path: 'src/pages.tsx', content: '' },
      { path: 'src/billing.tsx', content: '' },
      { path: 'src/Page.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts']).routes.map((route) => route.path),
      ['/a'],
    );
    assert.deepEqual(
      dependentsOf(files, ['src/pages.tsx']).routes.map((route) => route.path),
      ['/'],
    );
  });

  it('reads a namespace re-export of a barrel that names some of the router', () => {
    const files = [
      {
        path: 'src/inner.ts',
        content: "export { Route } from 'react-router-dom';",
      },
      { path: 'src/outer.ts', content: "export * as nav from './inner';" },
      {
        path: 'src/App.tsx',
        content: [
          "import { nav } from './outer';",
          "import * as o from './outer';",
          "import { A } from './A';",
          "import { B } from './B';",
          'export const App = () => (',
          '  <>',
          '    <nav.Route path="/a" element={<A />} />',
          '    <o.nav.Route path="/b" element={<B />} />',
          '  </>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx', 'src/B.tsx'])
        .routes.map((route) => route.path)
        .sort(),
      ['/a', '/b'],
    );
  });

  it("keeps the preview's @/ beside a Vite alias for something else", () => {
    const files = [
      {
        path: 'vite.config.ts',
        content:
          "export default { resolve: { alias: { utils: '/src/utils' } } };",
      },
      { path: 'src/utils/x.ts', content: '' },
      { path: 'src/card.ts', content: '' },
      {
        path: 'src/App.tsx',
        content: "import { x } from 'utils/x';\nimport { card } from '@/card';",
      },
    ];
    assert.deepEqual(
      importGraph(files)
        .edges.map((edge) => edge.to)
        .sort(),
      ['src/card.ts', 'src/utils/x.ts'],
    );
  });

  it('reads a Vite alias entry whose replacement comes before find', () => {
    const files = [
      {
        path: 'vite.config.ts',
        content:
          "import path from 'node:path';\nexport default { resolve: { alias: [{ replacement: path.resolve(__dirname, './src'), find: '~' }] } };",
      },
      { path: 'src/button.ts', content: '' },
      { path: 'src/App.tsx', content: "import { button } from '~/button';" },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/button.ts'],
    );
  });

  it('ignores a Vite alias that is commented out', () => {
    const files = [
      {
        path: 'vite.config.ts',
        content: [
          'export default {',
          "  // resolve: { alias: { utils: '/src/utils' } },",
          "  /* alias: [{ find: '~', replacement: '/src' }] */",
          '};',
        ].join('\n'),
      },
      { path: 'src/utils/x.ts', content: '' },
      { path: 'src/button.ts', content: '' },
      {
        path: 'src/App.tsx',
        content: "import { x } from 'utils/x';\nimport { b } from '~/button';",
      },
    ];
    assert.deepEqual(importGraph(files).edges, []);
  });

  it('reads imported elements in either branch of a route element', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Routes, Route } from 'react-router-dom';",
          "import { adminElement } from './admin';",
          "import { guestElement } from './guest';",
          "import { xElement } from './x';",
          "import { yElement } from './y';",
          'export const App = ({ loggedIn }) => (',
          '  <Routes>',
          '    <Route path="/admin" element={loggedIn ? adminElement : guestElement} />',
          '    <Route path="/x" element={loggedIn ? xElement : yElement} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/admin.tsx', content: '' },
      { path: 'src/guest.tsx', content: '' },
      { path: 'src/x.tsx', content: '' },
      { path: 'src/y.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/admin.tsx']).routes.map((route) => route.path),
      ['/admin'],
    );
  });

  it('reads middleware a route spreads into its array', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { adminMiddleware } from './mw';",
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, middleware: [...adminMiddleware] },",
          "  { path: '/b', Component: B },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/mw.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/mw.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it("does not let a barrel's type re-export hide the router's Route", () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "export type { Route } from './types';",
          "export * from 'react-router-dom';",
        ].join('\n'),
      },
      {
        path: 'src/types.ts',
        content: 'export type Route = { path: string };',
      },
      {
        path: 'src/App.tsx',
        content: [
          "import { Routes, Route } from './router';",
          "import { A } from './A';",
          'export const App = () => (',
          '  <Routes>',
          '    <Route path="/a" element={<A />} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/A.tsx']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('leaves a protocol-relative stylesheet import to its host', () => {
    const graph = importGraph([
      {
        path: 'src/app.css',
        content: "@import url('//fonts.example.com/theme.css');",
      },
    ]);
    assert.deepEqual(graph.edges, []);
    assert.deepEqual(graph.unfollowed, []);
  });

  it('reports an import under a Vite alias whose target is computed', () => {
    const graph = importGraph([
      {
        path: 'vite.config.ts',
        content:
          'const srcDir = process.env.SRC_DIR;\nexport default { resolve: { alias: { utils: srcDir } } };',
      },
      { path: 'src/button.ts', content: '' },
      { path: 'src/App.tsx', content: "import { b } from 'utils/button';" },
    ]);
    assert.deepEqual(graph.edges, []);
    assert.deepEqual(
      graph.unfollowed.map((each) => [each.path, each.line]),
      [['src/App.tsx', 1]],
    );
  });

  it('reads a stored handler alias of a bracketed member', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { api } from './api';",
          "const load = api['load'];",
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, loader: load },",
          "  { path: '/b', Component: B },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/api.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads middleware a stored array spreads', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { adminMiddleware } from './mw';",
          'const middleware = [...adminMiddleware];',
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, middleware },",
          "  { path: '/b', Component: B },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/mw.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/mw.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('follows a route handler through any number of local functions', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { fetchA } from './api';",
          'const l5 = () => fetchA();',
          'const l4 = () => l5();',
          'const l3 = () => l4();',
          'const l2 = () => l3();',
          'const l1 = () => l2();',
          'const loop = () => loop();',
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, loader: () => l1() },",
          "  { path: '/b', Component: B, loader: loop },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/api.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads a route handler from a local handler map', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { loadA } from './loadA';",
          "import { loadB } from './loadB';",
          'const loaders = { a: loadA, b: loadB };',
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, loader: loaders.a },",
          "  { path: '/b', Component: B, loader: loaders.b },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/loadA.ts', content: '' },
      { path: 'src/loadB.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/loadA.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('reads a route handler written as a method of a local handler map', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { A } from './A';",
          "import { B } from './B';",
          "import { fetchUsers } from './api';",
          'const loaders = { users() { return fetchUsers(); } };',
          'export const router = createBrowserRouter([',
          "  { path: '/a', Component: A, loader: loaders.users },",
          "  { path: '/b', Component: B },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
      { path: 'src/api.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/api.ts']).routes.map((route) => route.path),
      ['/a'],
    );
  });

  it('follows a lazy loader through any number of local names', () => {
    const names = Array.from({ length: 10 }, (_, i) => `l${i}`);
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "const l9 = () => import('./Feature');",
          ...names
            .slice(0, 9)
            .map((name, i) => `const ${name} = ${names[i + 1]};`),
          'export const router = createBrowserRouter([',
          "  { path: '/f', lazy: l0 },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/Feature.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Feature.tsx'])
        .routes.filter((route) => route.file === 'src/Feature.tsx')
        .map((route) => route.path),
      ['/f'],
    );
  });

  it('does not trust a Vite alias replacement with a fallback', () => {
    const graph = importGraph([
      {
        path: 'vite.config.ts',
        content:
          "export default { resolve: { alias: { utils: process.env.SRC_DIR ?? '/src/utils' } } };",
      },
      { path: 'src/utils/x.ts', content: '' },
      { path: 'src/App.tsx', content: "import { x } from 'utils/x';" },
    ]);
    assert.deepEqual(graph.edges, []);
    assert.equal(graph.unfollowed.length, 1);
  });

  it('does not trust a Vite alias replacement built by concatenation', () => {
    const graph = importGraph([
      {
        path: 'vite.config.ts',
        content:
          "export default { resolve: { alias: { utils: '/src' + process.env.FLAVOR } } };",
      },
      { path: 'src/x.ts', content: '' },
      { path: 'src/App.tsx', content: "import { x } from 'utils/x';" },
    ]);
    assert.deepEqual(graph.edges, []);
    assert.equal(graph.unfollowed.length, 1);
  });

  it('reads a Vite alias replacement followed by other keys', () => {
    const graph = importGraph([
      {
        path: 'vite.config.ts',
        content: [
          'export default { resolve: { alias: [',
          "  { find: 'utils', replacement: path.resolve(__dirname, './src/utils'), customResolver: resolver, },",
          '] } };',
        ].join('\n'),
      },
      { path: 'src/utils/x.ts', content: '' },
      { path: 'src/App.tsx', content: "import { x } from 'utils/x';" },
    ]);
    assert.deepEqual(
      graph.edges.map((edge) => edge.to),
      ['src/utils/x.ts'],
    );
  });

  it('reads a route handler from a nested local handler map', () => {
    const files = [
      {
        path: 'src/main.tsx',
        content: [
          "import { createBrowserRouter } from 'react-router-dom';",
          "import { Users } from './Users';",
          "import { fetchUsers } from './fetchUsers';",
          'const loaders = { admin: { users: fetchUsers } };',
          'export const router = createBrowserRouter([',
          "  { path: '/admin/users', Component: Users, loader: loaders.admin.users },",
          ']);',
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
      { path: 'src/fetchUsers.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/fetchUsers.ts']).routes.map(
        (route) => route.path,
      ),
      ['/admin/users'],
    );
  });

  it('does not read a menu item in a router file as a route', () => {
    const files = [
      {
        path: 'src/Nav.tsx',
        content: [
          "import { Link } from 'react-router-dom';",
          "import { open } from './open';",
          "const items = [{ path: '/billing', label: 'Billing', action: open }];",
          'export const Nav = () => items.map((item) => <Link to={item.path} />);',
        ].join('\n'),
      },
      { path: 'src/open.ts', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/open.ts']).routes, []);
  });

  it('reads a route array typed RouteObject[]', () => {
    const files = [
      {
        path: 'src/routes.ts',
        content: [
          "import type { RouteObject } from 'react-router-dom';",
          "import { save } from './save';",
          "export const routes: RouteObject[] = [{ path: '/save', action: save }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/save src/save.ts'],
    );
  });

  it('reads the fields a JSX route spreads in, under its parent', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Users from './Users';",
          "const child = { path: 'users', Component: Users };",
          'export const app = (',
          '  <Route path="/admin">',
          '    <Route {...child} />',
          '  </Route>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Users.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/admin/users src/Users.tsx'],
    );
  });

  it('reads a route component a function declares again as that local', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Old';",
          "import Local from './Local';",
          'export function App() {',
          '  const Page = Local;',
          '  return <Route path="/x" Component={Page} />;',
          '}',
        ].join('\n'),
      },
      { path: 'src/Old.tsx', content: '' },
      { path: 'src/Local.tsx', content: '' },
    ];
    assert.deepEqual(dependentsOf(files, ['src/Old.tsx']).routes, []);
    assert.deepEqual(
      dependentsOf(files, ['src/Local.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Local.tsx'],
    );
  });

  it('reads a route array passed to a renamed router factory', () => {
    const files = [
      {
        path: 'src/router.ts',
        content: [
          "import { createBrowserRouter as makeRouter } from 'react-router-dom';",
          "import { save } from './save';",
          "export const router = makeRouter([{ path: '/save', action: save }]);",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/save src/save.ts'],
    );
  });

  it('reads a local lazy component as only its own module', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "import { Route } from 'react-router-dom';",
          "import Page from './Old';",
          'export function App() {',
          "  const Page = lazy(() => import('./New'));",
          '  return <Route path="/x" element={<Page />} />;',
          '}',
        ].join('\n'),
      },
      { path: 'src/Old.tsx', content: '' },
      { path: 'src/New.tsx', content: '' },
    ];
    const routes = (target: string) =>
      dependentsOf(files, [target])
        .routes.filter((route) => route.file === target)
        .map((route) => route.path);
    assert.deepEqual(routes('src/New.tsx'), ['/x']);
    assert.deepEqual(routes('src/Old.tsx'), []);
  });

  it('reads a var child array in its whole function', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Users from './Users';",
          'export function App() {',
          '  if (true) {',
          '    var kids = [<Route key="u" path="users" element={<Users />} />];',
          '  }',
          '  return <Route path="/admin">{kids}</Route>;',
          '}',
        ].join('\n'),
      },
      { path: 'src/Users.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Users.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/admin/users src/Users.tsx'],
    );
  });

  it('lists a route under its error boundary', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import Page from './Page';",
          "import Oops from './Oops';",
          "import Crash from './Crash';",
          'export const app = <Route path="/x" element={<Page />} errorElement={<Oops />} />;',
          "export const routes = [{ path: '/y', Component: Page, ErrorBoundary: Crash }];",
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: '' },
      { path: 'src/Oops.tsx', content: '' },
      { path: 'src/Crash.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/Oops.tsx', 'src/Crash.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/x src/Oops.tsx', '/y src/Crash.tsx'],
    );
  });

  it('reads a route array typed with a renamed RouteObject', () => {
    const files = [
      {
        path: 'src/routes.ts',
        content: [
          "import type { RouteObject as AppRoute } from 'react-router-dom';",
          "import { save } from './save';",
          "export const routes: AppRoute[] = [{ path: '/save', action: save }];",
        ].join('\n'),
      },
      { path: 'src/save.ts', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/save.ts']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/save src/save.ts'],
    );
  });

  it('reads each child array in the scope it is used in', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Route } from 'react-router-dom';",
          "import A from './A';",
          "import B from './B';",
          'export function One() {',
          '  const kids = [<Route key="a" path="a" element={<A />} />];',
          '  return <Route path="/one">{kids}</Route>;',
          '}',
          'export function Two() {',
          '  const kids = [<Route key="b" path="b" element={<B />} />];',
          '  return <Route path="/two">{kids}</Route>;',
          '}',
        ].join('\n'),
      },
      { path: 'src/A.tsx', content: '' },
      { path: 'src/B.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files)
        .routes.map((route) => `${route.path} ${route.file}`)
        .sort(),
      ['/one/a src/A.tsx', '/two/b src/B.tsx'],
    );
  });

  it('reads src on any intrinsic JSX element, as written', () => {
    const files = [
      {
        path: 'src/Embed.tsx',
        content: [
          'export const embed = <iframe src="/frame.html" />;',
          'export const link = <a href="/about">About</a>;',
        ].join('\n'),
      },
      { path: 'frame.html', content: '' },
      { path: 'about.tsx', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['frame.html'],
    );
  });

  it('keeps a route a package component renders, in the router', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { Navigate, Route } from 'react-router-dom';",
          'export const app = <Route path="/old" element={<Navigate to="/new" />} />;',
        ].join('\n'),
      },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/App.tsx']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['/old src/App.tsx'],
    );
  });

  it('imports a root-relative sheet from public, then the root', () => {
    const files = [
      {
        path: 'app/styles/main.css',
        content: "@import '/theme.css';\n@import url('/base.css');",
      },
      { path: 'app/styles/theme.css', content: '' },
      { path: 'public/theme.css', content: '' },
      { path: 'app/styles/base.css', content: '' },
      { path: 'base.css', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['public/theme.css', 'base.css'],
    );
  });

  it('reads a wrapped lazy import as the page', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import { lazy } from 'react';",
          "const Page = lazy(() => import('./Page').then((m) => ({ default: m.Page })));",
          'const Other = lazy(async () => {',
          "  const m = await import('./Other');",
          '  return { default: m.Other };',
          '});',
          'export const app = (',
          '  <Routes>',
          '    <Route path="/page" element={<Page />} />',
          '    <Route path="/other" element={<Other />} />',
          '  </Routes>',
          ');',
        ].join('\n'),
      },
      { path: 'src/Page.tsx', content: 'export function Page() {}' },
      { path: 'src/Other.tsx', content: 'export function Other() {}' },
    ];
    assert.deepEqual(
      importGraph(files).routes.map((route) => `${route.path} ${route.file}`),
      ['/page src/Page.tsx', '/other src/Other.tsx'],
    );
  });

  it('follows a Less import that carries options', () => {
    const files = [
      {
        path: 'src/styles/main.less',
        content:
          "@import (reference) './tokens.less';\n@import (css, optional) 'theme';",
      },
      { path: 'src/styles/tokens.less', content: '' },
      { path: 'src/styles/theme.less', content: '' },
    ];
    assert.deepEqual(
      importGraph(files).edges.map((edge) => edge.to),
      ['src/styles/tokens.less', 'src/styles/theme.less'],
    );
  });
});

describe('what depends on a file', () => {
  it('lists direct and indirect dependents and the routes they reach', () => {
    const found = dependentsOf(project, ['src/components/ui/button.tsx']);
    assert.deepEqual(
      found.direct.map((entry) => entry.path),
      [
        'src/components/Hero.tsx',
        'src/components/ui/index.ts',
        'src/pages/Home.tsx',
        'src/pages/Pricing.tsx',
      ],
    );
    assert.deepEqual(found.indirect, [
      // The page that loads the entry module depends on it too.
      { path: 'index.html', via: 'src/main.tsx' },
      { path: 'src/App.tsx', via: 'src/pages/Home.tsx' },
      { path: 'src/main.tsx', via: 'src/App.tsx' },
    ]);
    assert.deepEqual(
      found.routes.map((route) => route.path),
      ['/', '/pricing'],
    );
    assert.ok(found.unfollowed.length > 0, 'the glob must be reported');
  });

  it('lists the routes a changed router declares', () => {
    const files = [
      {
        path: 'src/App.tsx',
        content: [
          "import Reports from './Reports';",
          'export const app = <Route path="/reports" element={<Reports />} />;',
        ].join('\n'),
      },
      { path: 'src/Reports.tsx', content: 'export default function R() {}' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['src/App.tsx']).routes.map((route) => route.path),
      ['/reports'],
    );
  });

  it('wraps every configured route in the framework root module', () => {
    const files = [
      {
        path: 'app/routes.ts',
        content: [
          "import { index, route } from '@react-router/dev/routes';",
          "export default [index('routes/home.tsx'), route('about', 'routes/about.tsx')];",
        ].join('\n'),
      },
      { path: 'app/root.tsx', content: "import './app.css';" },
      { path: 'app/app.css', content: '' },
      { path: 'app/routes/home.tsx', content: '' },
      { path: 'app/routes/about.tsx', content: '' },
    ];
    assert.deepEqual(
      dependentsOf(files, ['app/app.css']).routes.map(
        (route) => `${route.path} ${route.file}`,
      ),
      ['(index) app/root.tsx', 'about app/root.tsx'],
    );
  });

  it('names a file the project does not have instead of guessing', () => {
    const found = dependentsOf(project, ['src/nope.tsx', 'src/lib/utils.ts']);
    assert.deepEqual(found.missing, ['src/nope.tsx']);
    assert.deepEqual(found.files, ['src/lib/utils.ts']);
  });

  it('leaves out files that are themselves being changed', () => {
    const found = dependentsOf(project, [
      'src/components/ui/button.tsx',
      'src/components/Hero.tsx',
    ]);
    assert.ok(
      !found.direct.some((entry) => entry.path === 'src/components/Hero.tsx'),
    );
  });
});

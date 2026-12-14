import { DocPage } from '../components/SiteChrome';
import { DOC_GUIDES, metaFor } from '../site';

/**
 * Data portability (D215): what a vibld project and account export, in
 * which formats, and how. It describes the exports and makes no claim about
 * which law applies. Each fact is the code's, as of CHECKED:
 *
 * - the archive: apps/web/src/export/zip.ts, components/ExportButton.tsx;
 * - the push: apps/web/worker/github-push.ts, github-handlers.ts and
 *   media-export.ts (MAX_EXPORT_MEDIA_FILE_BYTES, MAX_EXPORT_MEDIA_BYTES);
 * - the API: apps/web/worker/openapi.ts; the checkpoint cap is
 *   MAX_CHECKPOINTS in generation-store.ts;
 * - the MCP server: apps/web/worker/mcp-server.ts;
 * - deletion: apps/web/worker/account-deletion-store.ts (PURGE_AFTER_DAYS)
 *   and principal.ts (`deletion-scheduled`).
 */
const GUIDE = DOC_GUIDES.find((g) => g.slug === 'data-portability')!;
const CHECKED = '2026-10-11';

export function meta() {
  return metaFor('/docs/data-portability');
}

export default function DataPortability() {
  return (
    <DocPage guide={GUIDE} updated={CHECKED}>
      <p>
        Everything a vibld project is made of, and how to get each part out.
        This page describes the exports as they work today. It does not say
        which law applies to them; the{' '}
        <a href="/legal/privacy">Privacy Policy</a> covers your rights over your
        information.
      </p>

      <h2>At a glance</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">How it comes out</th>
            <th scope="col">Format</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>The project’s code</td>
            <td>Download .zip, Push to GitHub, the API, the MCP server</td>
            <td>Zip archive, a Git commit, JSON</td>
          </tr>
          <tr>
            <td>Earlier checkpoints</td>
            <td>The API and the MCP server</td>
            <td>JSON</td>
          </tr>
          <tr>
            <td>Images and video you uploaded</td>
            <td>Push to GitHub (the ones the code uses), the API</td>
            <td>The files as uploaded</td>
          </tr>
          <tr>
            <td>The conversation and the project’s settings</td>
            <td>The API</td>
            <td>JSON</td>
          </tr>
          <tr>
            <td>Your plan and billing</td>
            <td>The billing portal, the API</td>
            <td>Stripe’s portal, JSON</td>
          </tr>
        </tbody>
      </table>

      <h2>The code</h2>
      <p>
        A project is ordinary source: a Vite and React app with a{' '}
        <code>package.json</code>, a <code>README.md</code> that says how to run
        and build it, and a <code>DESIGN.md</code> when the build wrote a spec.
        There is no vibld runtime in it. A project may carry a{' '}
        <code>.vibld/</code> folder of build metadata; nothing else in the
        project uses it, so deleting it breaks nothing. Four ways to take it,
        each reading the last accepted checkpoint:
      </p>
      <ul>
        <li>
          <strong>Download .zip</strong>, under <strong>Ship</strong>. The
          archive is made in your browser, from the checkpoint’s files exactly
          as they are, and named <code>vibld-&lt;revision&gt;.zip</code>. It
          holds the code only: no history, no conversation, no media.
        </li>
        <li>
          <strong>Push to GitHub</strong>, under <strong>Ship</strong>. One
          commit on a branch named <code>vibld/&lt;revision&gt;</code> and a
          pull request against the repository’s default branch, in a new
          repository on your GitHub account or an existing one you can push to,
          an organization’s included. It is one way: vibld does not read code
          back from GitHub.{' '}
          <a href="/docs/taking-your-code">Taking your code with you</a> has the
          details.
        </li>
        <li>
          <strong>The API.</strong>{' '}
          <code>GET /api/projects/&#123;id&#125;/files</code> answers with every
          file as <code>&#123;path, content&#125;</code> JSON. See{' '}
          <a href="/docs/api">The builder API</a>.
        </li>
        <li>
          <strong>The MCP server</strong> at <code>app.vibld.com/mcp</code>.{' '}
          <code>list_files</code> and <code>read_files</code> read the same
          files from an assistant you connect, once you approve editing.
        </li>
      </ul>

      <h2>Checkpoints</h2>
      <p>
        Every accepted build, repair, edit and restore is a checkpoint.{' '}
        <code>GET /api/projects/&#123;id&#125;/checkpoints</code> lists the
        newest 100, and <code>GET /api/projects/&#123;id&#125;/files</code> with{' '}
        <code>?revision=</code> reads any of them, as{' '}
        <code>list_checkpoints</code> and <code>read_files</code> do over MCP.
        Older checkpoints, and versions a run produced that were never accepted,
        have no export.
      </p>

      <h2>Images and video</h2>
      <p>
        Files you upload to the media library are kept as uploaded (JPEG, PNG,
        GIF, WebP, AVIF, MP4 or WebM).
      </p>
      <ul>
        <li>
          A push to GitHub adds the ones the code uses as{' '}
          <code>public/media/&lt;name&gt;</code>, up to 12 MB a file and 32 MB a
          push. The push names any file it left out.
        </li>
        <li>
          <code>GET /api/media</code> lists the library, and{' '}
          <code>GET /api/media/file?path=</code> answers with one file’s bytes.
        </li>
        <li>The .zip download does not include media.</li>
      </ul>

      <h2>The conversation and settings</h2>
      <p>
        <code>GET /api/projects/&#123;id&#125;</code> answers with the project’s
        conversation (each message, what the builder said back, and the
        checkpoint it produced) and its settings, including standing
        instructions and style choices, as JSON. Neither is in the .zip, the
        push or the MCP server.
      </p>

      <h2>Builds</h2>
      <p>
        <code>GET /api/runs?project=</code> lists a project’s last 20 runs:
        model, tokens, cost, how each ended and how long it took. Detailed build
        logs have no export.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>
          <strong>Billing.</strong> <strong>Manage billing</strong> opens
          Stripe’s billing portal for your subscription and payment method;{' '}
          <code>GET /api/billing/status</code> answers with your plan and this
          period’s spend.
        </li>
        <li>
          <strong>Referrals.</strong> <code>GET /api/referral/status</code>{' '}
          answers with your code and what it has earned.
        </li>
        <li>
          <strong>Deleting your account.</strong> Content is purged 30 days
          after you ask. Until then you can cancel, but every other request is
          refused, exports included, so take what you want first.
        </li>
        <li>
          <strong>Anything else.</strong> There is no single download of a whole
          account. The <a href="/legal/privacy">Privacy Policy</a> says how to
          ask for a copy of your information.
        </li>
      </ul>
    </DocPage>
  );
}

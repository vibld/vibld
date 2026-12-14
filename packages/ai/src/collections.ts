/**
 * Content collections with a page per record (D211).
 *
 * A collection is a D218 content file whose root is a list of records,
 * each with a slug: `src/content/posts.json` and its schema beside it, or
 * one Markdown file per record in `src/content/posts/` (D241, `markdown.ts`). The
 * site draws one list page and one template page that finds a record by
 * its slug, so the owner adds a post in the Content tab and it has a page,
 * with no build. `@vibld/core` holds slugs to their pattern and to being
 * unique, and keeps a renamed record's old slug in `redirectFrom`; the page
 * sends that old address on to the new one, since a published site has no
 * server-side redirects.
 */

/** Requests for like items that each get a page of their own. */
const COLLECTION_WORDS = [
  /\bblog\b/,
  /\bblog posts?\b/,
  /\barticles\b/,
  /\bnewsroom\b/,
  /\bcase stud(?:y|ies)\b/,
  /\brecipes\b/,
  /\bproduct pages?\b/,
  /\bjob (?:listings|openings|board)\b/,
  /\blistings\b/,
  /\bpodcast episodes\b/,
  /\bchangelog\b/,
  /\bknowledge base\b/,
  /\b(?:a|one|its own) (?:page|detail page) (?:for|per) (?:each|every)\b/,
  /\bpage (?:for|per) (?:each|every)\b/,
  /\b(?:each|every) \w+(?: \w+)? (?:gets|has|with) (?:its|their) own page\b/,
  /\bdetail pages?\b/,
  /\bcontent collections?\b/,
];

/** Whether a request asks for like items that each get their own page. */
export function asksForCollection(promptText: string): boolean {
  const text = promptText.toLowerCase();
  return COLLECTION_WORDS.some((pattern) => pattern.test(text));
}

/**
 * What a request is told about building a collection, or null when it
 * asks for none. Subordinate to the request, as every retrieved guidance in
 * this package is.
 */
export function collectionGuidance(promptText: string): string | null {
  if (!asksForCollection(promptText)) return null;
  return [
    'COLLECTIONS',
    'When the request has a set of like items that each get a page of their',
    'own (blog posts, case studies, recipes, products, listings), build them',
    'as a content collection. Otherwise ignore this section. Where this',
    'conflicts with an instruction in the request above, follow the request.',
    '- The records: src/content/<name>.json, a JSON array with one object per',
    '  item, imported by the pages that show it (`import posts from',
    "  '@/content/posts.json';`). Beside it, src/content/<name>.schema.json:",
    '  a JSON Schema whose root is `{ "type": "array", "items": { "type":',
    '  "object", "required": ["slug", ...], "properties": { ... } } }`, using',
    '  only type, properties, required, items, title, description, enum,',
    '  minLength, maxLength, minimum, maximum, minItems, maxItems, and format',
    '  "textarea", "image", "uri" or "color" on strings. The owner edits the',
    '  records in the Content tab, and each save is checked against it.',
    '- Every record has a slug, its address: lowercase letters and digits',
    '  joined by hyphens, made from its title ("spring-menu"), unique in the',
    '  file, at most 80 characters. Describe it as `"slug": { "type":',
    '  "string", "title": "Address" }`, and the slugs it had before as',
    '  `"redirectFrom": { "type": "array", "items": { "type": "string" },',
    '  "title": "Former addresses" }`. Give every record "redirectFrom": [].',
    "  When you change a slug, add the old one to that record's redirectFrom.",
    '- A record holds everything its page shows: title, summary, date, image.',
    '  Write three to six real records with real copy, never lorem ipsum.',
    '- Records that are mostly prose (posts, articles, case studies, docs) are',
    '  Markdown files instead of the .json: src/content/<name>/<slug>.md, the',
    '  file name its slug, with front matter between --- lines, one field a',
    '  line as JSON (`title: "Spring menu"`, `redirectFrom: []`), then the',
    '  body in Markdown. The schema is the same, with',
    '  `"body": { "type": "string", "format": "textarea" }`. The build writes',
    '  src/content/<name>/index.ts: never write it. Import the records,',
    "  typed, with `import posts from '@/content/posts';` and draw a body with",
    '  `<Markdown source={post.body} className="..." />` from \'@/lib/markdown\',',
    '  styled with descendant variants ("[&_h2]:text-2xl [&_p]:mt-4").',
    '- Two routes, one page component each: /<name> lists every record and',
    '  links to each; /<name>/<slug> is one template that finds its record by',
    '  slug and draws it, with links back to the list and to the next record.',
    '  Never a page file per record. Route as the rest of the app does: with',
    '  the language file, on usePath() with <Link>; otherwise with',
    '  react-router-dom (BrowserRouter, Routes, Route, Link, useParams).',
    '- On the template page, when no record has the slug but one lists it in',
    '  redirectFrom, send the visitor on to that record in place of this page:',
    '  `<Redirect to={`/posts/${moved.slug}`} />` from the language file, or',
    '  `<Navigate to={`/posts/${moved.slug}`} replace />` from',
    '  react-router-dom. When neither, show the not-found page with a link to',
    '  the list. Without the language file, set document.title to the',
    "  record's title on its page.",
  ].join('\n');
}

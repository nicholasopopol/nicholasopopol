// Builds stats.svg from the GitHub GraphQL API, counting private and org work.
// Needs GH_TOKEN: a token of the profile owner (classic PAT with read:user, read:org; add repo for per-repo detail).
import { writeFileSync } from "node:fs";

const token = process.env.GH_TOKEN;
if (!token) throw new Error("GH_TOKEN is not set");

async function gql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const { viewer } = await gql(`{ viewer { login name createdAt
  organizations(first: 100) { totalCount }
  repositoriesContributedTo(first: 1, includeUserRepositories: true, contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, PULL_REQUEST_REVIEW]) { totalCount } } }`);

const now = new Date();
const yearAgo = new Date(now); yearAgo.setFullYear(now.getFullYear() - 1);

const fields = `contributionCalendar { totalContributions }
  totalCommitContributions totalPullRequestContributions totalIssueContributions
  totalPullRequestReviewContributions restrictedContributionsCount`;
const q = `query($from: DateTime!, $to: DateTime!) { viewer { contributionsCollection(from: $from, to: $to) { ${fields} } } }`;
const range = async (from, to) => (await gql(q, { from: from.toISOString(), to: to.toISOString() })).viewer.contributionsCollection;

const year = await range(yearAgo, now);

// Lifetime total: one query per year (the API allows at most a year per query).
let lifetime = 0;
for (let from = new Date(viewer.createdAt); from < now; ) {
  const to = new Date(from); to.setFullYear(from.getFullYear() + 1);
  const c = await range(from, to < now ? to : now);
  lifetime += c.contributionCalendar.totalContributions;
  from = to;
}

const fmt = (n) => n.toLocaleString("en-US");
const rows = [
  ["Contributions (last year)", year.contributionCalendar.totalContributions],
  ["In private and org repos", year.restrictedContributionsCount],
  ["Contributions (all time)", lifetime],
  ["Organizations", viewer.organizations.totalCount],
];

const title = `${viewer.name || viewer.login}'s GitHub stats`;
const rowH = 25, top = 62, h = top + rows.length * rowH + 12, w = 420;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<style>
  .t{font:600 18px 'Segoe UI',Ubuntu,Helvetica,Arial,sans-serif;fill:#2f80ed}
  .l{font:600 14px 'Segoe UI',Ubuntu,Helvetica,Arial,sans-serif;fill:#8b949e}
  .v{font:700 14px 'Segoe UI',Ubuntu,Helvetica,Arial,sans-serif;fill:#8b949e}
  @media (prefers-color-scheme: dark){.l,.v{fill:#c9d1d9}}
</style>
<text x="25" y="36" class="t">${esc(title)}</text>
${rows.map(([l, v], i) => `<text x="25" y="${top + i * rowH + 14}" class="l">${esc(l)}:</text><text x="${w - 25}" y="${top + i * rowH + 14}" class="v" text-anchor="end">${fmt(v)}</text>`).join("\n")}
</svg>
`;
writeFileSync("stats.svg", svg);
console.log(rows.map(([l, v]) => `${l}: ${v}`).join("\n"));

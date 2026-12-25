// Looks for models on Hugging Face, where their makers publish them: repositories holding GGUF files (the format the built-in
// engine runs), and the files of one repository with their size and sha256. Nothing is asked until the user opens or searches the list.
const HUB = "https://huggingface.co";
const REPO = /^[\w.-]+\/[\w.-]+$/;

async function get(path, { fetchImpl = fetch, timeoutMs = 15_000 } = {}) {
  let res;
  try { res = await fetchImpl(`${HUB}${path}`, { signal: AbortSignal.timeout(timeoutMs) }); } catch { throw new Error("Hugging Face cannot be reached. Check the internet connection."); }
  if (!res.ok) throw new Error(res.status === 404 || res.status === 401 ? "This model was not found on Hugging Face." : `Hugging Face answered ${res.status}. Try again in a minute.`);
  return res.json();
}

const tag = (tags, name) => tags?.find((t) => t.startsWith(`${name}:`))?.slice(name.length + 1);

/** Repositories matching `query` (all when empty), the most downloaded first. */
export async function searchHub(query = "", opts = {}) {
  const q = new URLSearchParams({ filter: "gguf", sort: "downloads", direction: "-1", limit: String(opts.limit ?? 30) });
  if (query.trim()) q.set("search", query.trim());
  const list = await get(`/api/models?${q}`, opts);
  return list.filter((m) => !m.private && !m.gated && /text-generation|image-text-to-text|any-to-any|conversational/.test(`${m.pipeline_tag} ${m.tags}`))
    .map((m) => ({ repo: m.id, name: m.id.split("/")[1].replace(/[-_.]gguf$/i, ""), maker: m.id.split("/")[0], downloads: m.downloads ?? 0, likes: m.likes ?? 0,
      licence: tag(m.tags, "license") ?? null, sees: /image-text-to-text|any-to-any/.test(m.pipeline_tag ?? "") }));
}

const quantOf = (path) => path.match(/(?:^|[-_.])((?:UD-)?(?:I?Q\d\w*|BF16|F16|F32|TQ\d\w*|MXFP4\w*))\.gguf$/i)?.[1] ?? path.replace(/\.gguf$/i, "").split(/[-.]/).pop();

/** The model files of one repository, smallest first, and its picture reader (mmproj), if any. Split files are left out. */
export async function hubFiles(repo, opts = {}) {
  if (!REPO.test(repo ?? "")) throw new Error("That is not a Hugging Face model name (maker/model).");
  const tree = await get(`/api/models/${repo}/tree/main`, opts);
  const all = tree.filter((f) => /\.gguf$/i.test(f.path) && f.lfs?.oid).map((f) => ({ file: f.path, size: f.size, sha256: f.lfs.oid, quant: quantOf(f.path) }));
  const eyes = all.filter((f) => /mmproj/i.test(f.file)).sort((a, b) => a.size - b.size);
  const files = all.filter((f) => !/mmproj|imatrix|-of-\d+|draft|mtp|dflash|dspark/i.test(f.file)).sort((a, b) => a.size - b.size);
  return { repo, files, mmproj: eyes[0] ?? null };
}

export const fileUrl = (repo, file) => `${HUB}/${repo}/resolve/main/${file.split("/").map(encodeURIComponent).join("/")}`;

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = path.join(root, 'public')
const outFile = path.join(root, 'src', 'generated', 'maven.json')

async function walk(dir) {
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const files = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await walk(full)))
    else if (entry.isFile()) files.push(full)
  }
  return files
}

function fileType(name) {
  if (name.endsWith('-sources.jar')) return 'sources'
  if (name.endsWith('.jar')) return 'binary'
  if (name.endsWith('.pom')) return 'pom'
  if (name.endsWith('.module')) return 'module'
  if (/\.(md5|sha1|sha256|sha512)$/.test(name)) return 'checksum'
  if (name === 'maven-metadata.xml') return 'metadata'
  return 'other'
}

function versionSort(a, b) {
  return b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' })
}

await fs.mkdir(path.dirname(outFile), { recursive: true })
const files = await walk(publicDir)

const artifactMap = new Map()

for (const file of files) {
  const rel = path.relative(publicDir, file).split(path.sep).join('/')
  const parts = rel.split('/')
  if (parts.length < 5) continue

  const name = parts.pop()
  const version = parts.pop()
  const artifact = parts.pop()
  const group = parts.join('.')
  if (!group || !artifact || !version) continue

  const stat = await fs.stat(file)
  const key = `${group}:${artifact}`

  if (!artifactMap.has(key)) {
    artifactMap.set(key, {
      group,
      artifact,
      versions: new Map(),
    })
  }

  const entry = artifactMap.get(key)
  if (!entry.versions.has(version)) {
    entry.versions.set(version, { version, files: [] })
  }

  entry.versions.get(version).files.push({
    name,
    path: `/${rel}`,
    size: stat.size,
    type: fileType(name),
  })
}

const artifacts = [...artifactMap.values()]
  .map((entry) => ({
    group: entry.group,
    artifact: entry.artifact,
    versions: [...entry.versions.values()]
      .map((version) => ({
        version: version.version,
        files: version.files.sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => versionSort(a.version, b.version)),
  }))
  .sort((a, b) =>
    `${a.group}:${a.artifact}`.localeCompare(`${b.group}:${b.artifact}`),
  )

const manifest = {
  generatedAt: new Date().toISOString(),
  artifactCount: artifacts.length,
  versionCount: artifacts.reduce((total, item) => total + item.versions.length, 0),
  fileCount: artifacts.reduce(
    (total, item) =>
      total + item.versions.reduce((sum, version) => sum + version.files.length, 0),
    0,
  ),
  artifacts,
}

await fs.writeFile(outFile, `${JSON.stringify(manifest, null, 2)}\n`)
console.log(
  `Scanned ${manifest.fileCount} files into ${manifest.artifactCount} artifacts and ${manifest.versionCount} versions.`,
)
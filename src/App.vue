<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import hljs from 'highlight.js/lib/core'
import kotlin from 'highlight.js/lib/languages/kotlin'
import xml from 'highlight.js/lib/languages/xml'
import manifest from './generated/maven.json'

hljs.registerLanguage('kotlin', kotlin)
hljs.registerLanguage('xml', xml)

const query = ref('')
const copied = ref('')
const path = ref(readPath())

const artifacts = computed(() => manifest.artifacts ?? [])
const origin = window.location.origin
const source = 'https://github.com/ehshit/ehmaven'

function readPath() {
  const clean = window.location.pathname.replace(/^\/+|\/+$/g, '')
  return clean === 'index.html' ? '' : clean
}

function decodePath(value) {
  return value ? value.split('/').map((part) => decodeURIComponent(part)) : []
}

const segments = computed(() => decodePath(path.value))

const route = computed(() => {
  const parts = segments.value
  if (!parts.length) return { level: 'root' }

  for (const item of artifacts.value) {
    const groupParts = item.group.split('.')
    if (parts.length < groupParts.length) continue
    if (!groupParts.every((part, index) => parts[index] === part)) continue

    if (parts.length === groupParts.length) {
      return { level: 'group', group: item.group, groupParts }
    }

    if (parts[groupParts.length] !== item.artifact) continue

    if (parts.length === groupParts.length + 1) {
      return { level: 'artifact', group: item.group, groupParts, item }
    }

    const version = item.versions.find(
      (candidate) => candidate.version === parts[groupParts.length + 1],
    )
    if (version && parts.length === groupParts.length + 2) {
      return { level: 'version', group: item.group, groupParts, item, version }
    }
  }

  return { level: 'notfound', parts }
})

const groups = computed(() => {
  const map = new Map()
  for (const item of artifacts.value) {
    const row = map.get(item.group) ?? {
      name: item.group,
      artifacts: 0,
      versions: 0,
    }
    row.artifacts += 1
    row.versions += item.versions.length
    map.set(item.group, row)
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
})

const searchRows = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return []

  const rows = []
  for (const item of artifacts.value) {
    const groupParts = item.group.split('.')
    const head = `${item.group} ${item.artifact}`.toLowerCase()
    for (const version of item.versions) {
      if (!head.includes(needle) && !version.version.toLowerCase().includes(needle)) continue
      rows.push({
        kind: 'version',
        name: version.version,
        meta: `${item.group} / ${item.artifact}`,
        path: [...groupParts, item.artifact, version.version],
      })
    }
  }
  return rows
})

const entries = computed(() => {
  if (query.value.trim()) return searchRows.value

  const current = route.value
  if (current.level === 'root') {
    return groups.value.map((group) => {
      const groupParts = group.name.split('.')
      return {
        kind: 'group',
        name: group.name,
        meta: `${group.artifacts} artifact${group.artifacts === 1 ? '' : 's'} / ${group.versions} version${group.versions === 1 ? '' : 's'}`,
        path: groupParts,
      }
    })
  }

  if (current.level === 'group') {
    return artifacts.value
      .filter((item) => item.group === current.group)
      .map((item) => ({
        kind: 'artifact',
        name: item.artifact,
        meta: `${item.versions.length} version${item.versions.length === 1 ? '' : 's'}`,
        path: [...current.groupParts, item.artifact],
      }))
  }

  if (current.level === 'artifact') {
    return current.item.versions.map((version) => ({
      kind: 'version',
      name: version.version,
      meta: `${version.files.length} file${version.files.length === 1 ? '' : 's'}`,
      path: [...current.groupParts, current.item.artifact, version.version],
    }))
  }

  return []
})

const breadcrumbs = computed(() => {
  const parts = segments.value
  return parts.map((part, index) => ({
    name: part,
    path: parts.slice(0, index + 1),
  }))
})

function navigate(parts) {
  const clean = parts.map((part) => encodeURIComponent(part)).join('/')
  window.history.pushState({}, '', clean ? `/${clean}` : '/')
  path.value = clean
  query.value = ''
}

function onPopState() {
  path.value = readPath()
}

onMounted(() => window.addEventListener('popstate', onPopState))
onBeforeUnmount(() => window.removeEventListener('popstate', onPopState))

function size(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function label(type) {
  return {
    binary: 'jar',
    sources: 'sources',
    pom: 'pom',
    module: 'module',
    checksum: 'checksum',
    metadata: 'meta',
  }[type] ?? 'file'
}

function maven(item, version) {
  return `<repository>\n  <id>ehmaven</id>\n  <url>${origin}</url>\n</repository>\n\n<dependency>\n  <groupId>${item.group}</groupId>\n  <artifactId>${item.artifact}</artifactId>\n  <version>${version.version}</version>\n</dependency>`
}

function gradle(item, version) {
  return `repositories {\n  maven { url = uri("${origin}") }\n}\n\ndependencies {\n  implementation("${item.group}:${item.artifact}:${version.version}")\n}`
}

const mavenCode = computed(() =>
  route.value.level === 'version' ? maven(route.value.item, route.value.version) : '',
)

const gradleCode = computed(() =>
  route.value.level === 'version' ? gradle(route.value.item, route.value.version) : '',
)

const mavenHtml = computed(() =>
  mavenCode.value ? hljs.highlight(mavenCode.value, { language: 'xml' }).value : '',
)

const gradleHtml = computed(() =>
  gradleCode.value ? hljs.highlight(gradleCode.value, { language: 'kotlin' }).value : '',
)

async function copy(text, id) {
  await navigator.clipboard.writeText(text)
  copied.value = id
  setTimeout(() => {
    if (copied.value === id) copied.value = ''
  }, 1200)
}
</script>

<template>
  <main class="shell">
    <section class="page">
      <h1>ehmaven</h1>
      <p class="strong">Maven INSIDE of a static site!!!!</p>

      <div class="panel">
        <div class="toolbar">
          <input
            v-model="query"
            class="search"
            type="search"
            placeholder="search all packages"
            aria-label="Search"
          />
          <button class="ghost" type="button" @click="copy(origin, 'repo')">
            {{ copied === 'repo' ? 'copied' : 'copy repo url' }}
          </button>
        </div>
      </div>

      <div v-if="!query.trim() && route.level === 'version'" class="detail panel">
        <div class="path">
          <button type="button" @click="navigate([])">root</button>
          <template v-for="crumb in breadcrumbs" :key="crumb.path.join('/')">
            <span>/</span>
            <button type="button" @click="navigate(crumb.path)">
              {{ crumb.name }}
            </button>
          </template>
        </div>

        <div class="detail-head">
          <div>
            <h2>{{ route.version.version }}</h2>
          </div>
          <span>{{ route.version.files.length }} files</span>
        </div>

        <div class="detail-grid">
          <section class="detail-files">
            <h3>files</h3>
            <div class="file-list">
              <a
                v-for="file in route.version.files"
                :key="file.path"
                class="file-row"
                :href="file.path"
                target="_blank"
                rel="noreferrer"
              >
                <span class="file-type">{{ label(file.type) }}</span>
                <span class="file-name">{{ file.name }}</span>
                <span class="file-size">{{ size(file.size) }}</span>
              </a>
            </div>
          </section>

          <section class="detail-add">
            <div class="add-head">
              <h3>how to add</h3>
              <div class="actions">
                <button
                  class="mini"
                  type="button"
                  @click="copy(maven(route.item, route.version), 'maven')"
                >
                  {{ copied === 'maven' ? 'copied' : 'maven' }}
                </button>
                <button
                  class="mini"
                  type="button"
                  @click="copy(gradle(route.item, route.version), 'gradle')"
                >
                  {{ copied === 'gradle' ? 'copied' : 'gradle' }}
                </button>
              </div>
            </div>
            <pre><code class="hljs language-xml" v-html="mavenHtml"></code></pre>
            <pre><code class="hljs language-kotlin" v-html="gradleHtml"></code></pre>
          </section>
        </div>
      </div>

      <div v-else class="explorer panel">
        <div class="explorer-bar">
          <div class="path">
            <button type="button" @click="navigate([])">root</button>
            <template v-for="crumb in breadcrumbs" :key="crumb.path.join('/')">
              <span>/</span>
              <button type="button" @click="navigate(crumb.path)">
                {{ crumb.name }}
              </button>
            </template>
          </div>
          <span>{{ entries.length }} items</span>
        </div>

        <div v-if="entries.length" class="entries">
          <button
            v-for="entry in entries"
            :key="entry.path.join('/')"
            class="entry"
            type="button"
            @click="navigate(entry.path)"
          >
            <span class="entry-kind">{{ entry.kind }}</span>
            <span class="entry-name">{{ entry.name }}</span>
            <span class="entry-meta">{{ entry.meta }}</span>
          </button>
        </div>

        <div v-else class="empty">
          <p>Nothing was here :(</p>
        </div>
      </div>

      <footer class="footer">
        <span>{{ manifest.generatedAt ? `scanned ${manifest.generatedAt}` : 'waiting for scan' }}</span>
        <a :href="source" target="_blank" rel="noreferrer">github</a>
      </footer>
    </section>
  </main>
</template>
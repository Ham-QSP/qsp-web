/*
    Copyright (C) 2026 Florian MAZEN

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as
    published by the Free Software Foundation, either version 3 of the
    License, or (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * The version of the web client, shown in the footer, so that a build can be told from another:
 * - a release: the version of the release, which the release workflow writes in package.json (0.5.0);
 * - a snapshot, built after each merge on main: the next patch, the number of the run and the commit
 *   (0.4.1-snapshot.42+873e957);
 * - any other build, on the machine of a developer: from git, the next patch, the commits since the last release and
 *   the commit, marked dirty with changes not committed (0.4.1-dev.13+873e957.dirty), or the release itself on its
 *   tag (0.4.0).
 *
 * The next patch comes before the next release, whatever it is, and after the last one: in SemVer, 0.4.0-dev would
 * come before 0.4.0.
 *
 * Run by node, it prints the version of a snapshot: `node build/appVersion.ts snapshot <run number>`.
 */
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

/** The version of package.json while no release has written it. */
export const UNRELEASED = '0.0.0'

/** Where git is: the last release tag, the commits since, the commit, changes not committed. */
export interface GitPosition {
  /** Without its "v" (0.4.0); null when no release tag has been made yet. */
  release: string | null
  ahead: number
  commit: string
  dirty: boolean
}

/**
 * Reads the output of `git describe --tags --long --dirty --always --abbrev=7`: v0.4.0-13-g873e957-dirty, or only
 * the commit (873e957) when there is no tag.
 */
export function parseDescribe(describe: string): GitPosition | null {
  const text = describe.trim()
  const dirty = text.endsWith('-dirty')
  const bare = dirty ? text.slice(0, -'-dirty'.length) : text
  const tagged = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-(\d+)-g([0-9a-f]+)$/.exec(bare)
  if (tagged) return {release: tagged[1], ahead: Number(tagged[2]), commit: tagged[3], dirty}
  if (/^[0-9a-f]+$/.test(bare)) return {release: null, ahead: 0, commit: bare, dirty}
  return null
}

/** The next patch of a release: 0.4.1 after 0.4.0, and 0.4.0 after a pre-release of it (0.4.0-rc.1). */
export function nextPatch(release: string): string {
  const [core, preRelease] = release.split('-', 2)
  const [major, minor, patch] = core.split('.').map(Number)
  return preRelease === undefined ? `${major}.${minor}.${patch + 1}` : core
}

/** The version of a build on the machine of a developer. */
export function developmentVersion(position: GitPosition | null): string {
  if (position === null) return `${UNRELEASED}-dev`
  if (position.release !== null && position.ahead === 0 && !position.dirty) return position.release
  const base = position.release === null ? UNRELEASED : nextPatch(position.release)
  return `${base}-dev.${position.ahead}+${position.commit}${position.dirty ? '.dirty' : ''}`
}

/** The version of a snapshot, built after a merge on main by the run of the workflow. */
export function snapshotVersion(position: GitPosition, run: number): string {
  const base = position.release === null ? UNRELEASED : nextPatch(position.release)
  return `${base}-snapshot.${run}+${position.commit}`
}

/** A Docker tag of a version: Docker does not take the "+" of the build metadata. */
export function dockerTag(version: string): string {
  return version.replaceAll('+', '-')
}

/** Where git is, or null outside a clone (a Docker build, which leaves .git out). */
function gitPosition(): GitPosition | null {
  try {
    const describe = execFileSync('git', ['describe', '--tags', '--long', '--dirty', '--always', '--abbrev=7'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return parseDescribe(describe)
  } catch {
    return null
  }
}

/** The version of this build: the one of package.json once a workflow has written it, otherwise from git. */
export function buildVersion(packageJsonPath: string): string {
  const {version} = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {version?: string}
  if (version && version !== UNRELEASED) return version
  return developmentVersion(gitPosition())
}

// node build/appVersion.ts snapshot <run number>
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, run] = process.argv.slice(2)
  const position = gitPosition()
  if (command !== 'snapshot' || !/^\d+$/.test(run ?? '') || position === null) {
    console.error('usage, in a clone with its tags: node build/appVersion.ts snapshot <run number>')
    process.exit(1)
  }
  console.log(snapshotVersion(position, Number(run)))
}

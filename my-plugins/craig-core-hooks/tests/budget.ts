// Context budget for craig-core's instructions. Run: bun my-plugins/craig-core-hooks/tests/budget.ts [budget.json]
// (the argument names another budget file; tests/budget.test.sh uses it for broken ones).
//
// Budgets are additive, so they grow linearly with project types: one per role for the base every conversation of
// that role loads (the common file and ROLE_BASE), and one per project type per role for what that type adds (its
// shared file and that role's own files). The file lists come from hooks/loadout.ts, the table the mod loads by.
// Sizes are characters (UTF-16 units, as JavaScript counts them) of the files as they stand.
//
// Prints the whole table on every run, worst case per role (base plus every type) for information, and exits 1
// when a component is over its budget, a project type has no budget, a budget names a type that does not exist, or
// a limit is not a whole number of characters. instructions/budget.json holds the numbers; the README says how to
// change one.

import { PROJECT_TYPE_NAMES, type Role, baseFiles, typeFiles } from '../hooks/loadout'

// The bun globals this script uses, declared here because `claude plugin validate` type-checks it against the hooks
// environment, which has none of them.
declare global {
  interface ImportMeta {
    /** The script's own directory, as a file-system path (bun). */
    readonly dir: string
  }
  const Bun: { file(path: string): { text(): Promise<string>; json(): Promise<unknown> } }
  const console: { log(...args: unknown[]): void }
  const process: { readonly argv: readonly string[]; exit(code: number): never }
}

const ROLES: readonly Role[] = ['main', 'subagent']
const plugin = `${import.meta.dir}/..`
const budgetPath = process.argv[2] ?? `${plugin}/instructions/budget.json`
const failures: string[] = []

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A limit as budget.json gives it: a whole number of characters, 0 or more. Anything else is a failure (NaN). */
const limitAt = (value: unknown, where: string): number | undefined => {
  if (value === undefined) return undefined
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  failures.push(`${where} in ${budgetPath} is ${JSON.stringify(value)}: a limit is a whole number of characters, 0 or more.`)
  return Number.NaN
}

const raw: unknown = await Bun.file(budgetPath).json()
const base = isRecord(raw) && isRecord(raw.base) ? raw.base : {}
const types = isRecord(raw) && isRecord(raw.types) ? raw.types : {}
if (!isRecord(raw) || !isRecord(raw.base)) failures.push(`${budgetPath} has no "base" object.`)
if (!isRecord(raw) || !isRecord(raw.types)) failures.push(`${budgetPath} has no "types" object.`)
const baseLimit = (role: Role): number | undefined => limitAt(base[role], `base.${role}`)
const typeLimit = (type: string, role: Role): number | undefined => {
  const entry = types[type]
  return isRecord(entry) ? limitAt(entry[role], `types.${type}.${role}`) : undefined
}

const names = new Set<string>()
for (const role of ROLES) {
  for (const name of baseFiles(role)) names.add(name)
  for (const type of PROJECT_TYPE_NAMES) for (const name of typeFiles(role, type)) names.add(name)
}
const sizes = new Map<string, number>()
await Promise.all(
  [...names].map(async name => {
    sizes.set(name, (await Bun.file(`${plugin}/instructions/${name}`).text()).length)
  }),
)

const rows: string[][] = [['role', 'component', 'size', 'budget', 'files']]

const check = (role: Role, component: string, files: readonly string[], limit: number | undefined): number => {
  const size = files.reduce((sum, name) => sum + (sizes.get(name) ?? 0), 0)
  const detail = files.map(name => `${name} ${sizes.get(name) ?? 0}`).join(' + ')
  rows.push([role, component, String(size), limit === undefined ? 'none' : String(limit), detail])
  if (limit === undefined) {
    const type = component.replace(/^\+/u, '')
    failures.push(
      component === 'base'
        ? `${role} base: no budget. Add "${role}": N under "base" in instructions/budget.json.`
        : `${role} ${component}: no budget. Add "${type}": { "main": N, "subagent": N } under "types" in instructions/budget.json.`,
    )
  } else if (!Number.isNaN(limit) && size > limit) {
    failures.push(`${role} ${component}: ${size} characters, over its budget of ${limit} (${detail}).`)
  }
  return size
}

for (const role of ROLES) {
  let worst = check(role, 'base', baseFiles(role), baseLimit(role))
  for (const type of PROJECT_TYPE_NAMES) worst += check(role, `+${type}`, typeFiles(role, type), typeLimit(type, role))
  rows.push([role, 'worst case', String(worst), '-', 'base plus every type (information only)'])
}
for (const type of Object.keys(types)) {
  if (!(PROJECT_TYPE_NAMES as readonly string[]).includes(type)) {
    failures.push(`budget.json has a budget for "${type}", which is not a project type in hooks/loadout.ts: remove it.`)
  }
}

const widths = rows[0]?.map((_, col) => Math.max(...rows.map(row => (row[col] ?? '').length))) ?? []
for (const row of rows) console.log(row.map((cell, col) => (col === 2 || col === 3 ? cell.padStart(widths[col] ?? 0) : cell.padEnd(widths[col] ?? 0))).join('  ').trimEnd())
console.log()
if (failures.length === 0) {
  console.log('budget: every component is within its budget')
} else {
  for (const failure of failures) console.log(`FAIL ${failure}`)
  process.exit(1)
}
